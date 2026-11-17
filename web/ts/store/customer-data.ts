/**
 * NFT customer-data store (M1).
 *
 * Single source of truth for Magento private-content sections (cart, customer,
 * wishlist) shared by the header components. Replaces the per-component
 * `fetch('/customer/section/load')` that each of nftMinicart / nftCustomer /
 * nftWishlist ran on every page load (4 uncached round-trips/page).
 *
 * Follows Magento's private-content mechanism:
 *  - Cache sections in localStorage['mage-cache-storage'].
 *  - Reconcile the server-managed `private_content_version` cookie (bumped on
 *    every POST — login, add-to-cart — by Magento\Framework\App\PageCache\Version).
 *  - Hit /customer/section/load ONLY when the cache is cold, the version changed,
 *    or the TTL expired. On a warm cache a normal (GET) page makes 0 requests.
 *  - Refresh on `nft-cart-updated` (AJAX cart mutations) and the
 *    `reload-customer-section-data` invalidation event (also dispatched by Hyvä-compatible
 *    extensions, so kept as an alias).
 *  - Invalidate the sections a POST form affects (sections.xml, via the globals
 *    island) as it submits, like core's customer-data.js, so the page the POST
 *    lands on never paints the cached pre-POST count.
 *
 * Cold-cache paint: the store seeds from a server-rendered inline JSON island
 * (`#nft-section-data`, emitted by root.phtml via the GuestSectionSnapshot view
 * model) so the header shows valid (empty) state with no flash before the first
 * fetch resolves.
 *
 * Auth reconciliation (the robust bit): logout is a GET that bumps no version,
 * so the version check alone can't see it, and the depersonalized island is
 * always guest. So — exactly like Magento's own customer-data.js
 * (invalidateCacheByCloseCookieSession) — the server renders the visitor's REAL
 * isLoggedIn into #nft-globals (FPC-safe: it varies by CONTEXT_AUTH). On every
 * page the store compares it to the last-seen value and, on any change (login,
 * logout via any link, or a login/logout in another tab), wipes the cached
 * sections and refetches. This is what keeps the header from showing a stale
 * signed-in name after logout.
 */

import { globals } from '../util/globals';
import { getItem, setItem } from '../util/storage';

const STORAGE_KEY = 'mage-cache-storage';
const TIMEOUT_KEY = 'mage-cache-timeout';
const VERSION_KEY = 'private_content_version';
const STORE_KEY = 'last_visited_store';
/** Header sections a POST invalidated; the next page must not paint them from cache or island. */
const INVALIDATION_KEY = 'mage-cache-storage-section-invalidation';
/** Section cache lifetime; matches Magento's default 1h section TTL. */
const LIFETIME_MS = 3600 * 1000;
/** Sections the NFT header renders; the only ones we fetch/persist. */
const HEADER_SECTIONS = ['cart', 'customer', 'wishlist', 'compare-products'];

type Section = Record<string, unknown>;
type Sections = Record<string, Section>;

interface ReloadOptions {
    /** Surface the returned `messages` section as nft-message toasts (one-shot). */
    flashMessages?: boolean;
    /** Toast to show when flashMessages is set but the server returned none. */
    fallbackMessage?: string;
}

/**
 * What the store IS. What components see is the published `CustomerDataStore` in
 * `web/types/nft.d.ts`, whose `get()` is typed per section name.
 *
 * The two are deliberately not one type. The published one overloads `get` so a reader gets
 * `NftCartSection` rather than a bag of `unknown`, and an object literal cannot satisfy an
 * overloaded signature without a cast — which is the thing this type work exists to remove. So the
 * writer's view stays loose, the reader's view is precise, and `tests/unit/section-bags.spec.ts`
 * asserts the fields the header actually reads are the fields this store actually writes. That test
 * is the seam: it fails if either side moves without the other.
 */
export interface CustomerDataStore {
    sections: Sections;
    failed: string[];
    init(): void;
    get(name: string): Section;
    reload(names?: string[], opts?: ReloadOptions, retried?: boolean): Promise<void>;
    restore(): RestoreResult;
}

/** What `restore()` found when the page came back from the back/forward cache. */
export interface RestoreResult {
    /** The visitor logged in or out since the page was rendered: only a reload shows the right page. */
    authChanged: boolean;
    /** The private content version this page last saw. */
    previousVersion: string;
    /** The private content version now. */
    version: string;
}

export default function customerData(): CustomerDataStore {
    // Per-section request generations (T-15): a response may only write a
    // section if no newer request has since asked for that section. The guard
    // is per section, not per request — a global cancellation rule would
    // discard valid unrelated sections riding in an older response.
    const sectionGen: Record<string, number> = {};
    let seenVersion = getCookie(VERSION_KEY);

    return {
        sections: {},
        // Sections whose latest reload failed. An invalidated section has no data to fall back
        // on, so a reader shows an error here instead of waiting for data that is not coming.
        failed: [],

        init() {
            // Reconcile the cache against the server's real auth state FIRST: if the
            // visitor logged in or out (incl. a plain-GET logout, or a change in
            // another tab) the cached private sections are stale and must be dropped
            // before we read them — otherwise the header keeps the signed-out name.
            reconcileAuth();

            // Seed structural defaults from the inline server JSON, then overlay any
            // warm localStorage cache on top, so the header paints immediately.
            const invalidated = readInvalidated();
            const seeded: Sections = { ...readDefaultSectionData(), ...readStorage() };
            invalidated.forEach((name) => delete seeded[name]);
            this.sections = seeded;

            document.addEventListener('submit', invalidateOnPost, true);

            // Refresh header sections on any cart mutation or explicit invalidation.
            window.addEventListener('nft-cart-updated', () => {
                void this.reload(['cart', 'wishlist', 'messages'], {
                    flashMessages: true,
                    fallbackMessage: globals().i18n.addedToCart,
                });
            });
            window.addEventListener('reload-customer-section-data', () => {
                void this.reload(HEADER_SECTIONS);
            });
            // When the visitor accepts cookies, persist what we already hold so
            // the cache starts working immediately (no wait for the next page).
            window.addEventListener('nft-consent-granted', () =>
                writeStorage(this.sections, getCookie(VERSION_KEY)));

            // One reconciliation fetch, only when the cache is genuinely stale.
            if (invalidated.length || isStale()) {
                void this.reload(HEADER_SECTIONS);
            }
        },

        restore() {
            const previousVersion = seenVersion;
            const version = seenVersion = getCookie(VERSION_KEY);
            // The restored island still holds the auth state this page was rendered with.
            if (authChanged()) {
                return { authChanged: true, previousVersion, version };
            }
            // Another page may have refilled the cache since: repaint from it, fetch only if stale.
            const invalidated = readInvalidated();
            const seeded: Sections = { ...this.sections, ...readStorage() };
            invalidated.forEach((name) => delete seeded[name]);
            this.sections = seeded;
            if (invalidated.length || isStale()) {
                void this.reload(HEADER_SECTIONS);
            }
            return { authChanged: false, previousVersion, version };
        },

        get(name) {
            const section = this.sections[name];
            return section && typeof section === 'object' ? section : {};
        },

        async reload(names = HEADER_SECTIONS, opts = {}, retried = false) {
            // Stamp this request's claim on each section it asks for, and pin
            // the private-content version it was issued under (T-15).
            const mine: Record<string, number> = {};
            for (const name of names) {
                mine[name] = sectionGen[name] = (sectionGen[name] || 0) + 1;
            }
            const versionAtStart = seenVersion = getCookie(VERSION_KEY);
            this.failed = this.failed.filter((name) => !names.includes(name));
            const fail = (failing = names) => {
                const owned = failing.filter((name) => sectionGen[name] === mine[name]);
                this.failed = [...new Set([...this.failed, ...owned])];
            };
            try {
                const query = names.length ? '?sections=' + names.join(',') : '';
                // Island-derived base URL: a root-relative literal breaks
                // subdirectory installs and store-code-in-URL setups (T-13).
                const res = await fetch(globals().baseUrl + 'customer/section/load/' + query, {
                    headers: { 'X-Requested-With': 'XMLHttpRequest' },
                    credentials: 'same-origin',
                });
                if (!res.ok) {
                    // The caller only reloads after an OK POST, so the action
                    // itself succeeded — still surface the fallback feedback.
                    if (opts.flashMessages) {
                        flashMessages(undefined, opts.fallbackMessage);
                    }
                    fail();
                    return;
                }
                const data = (await res.json()) as Sections;

                // Messages are one-shot feedback for the action that triggered
                // this reload: surface them, never cache them.
                if (opts.flashMessages) {
                    flashMessages(data.messages, opts.fallbackMessage);
                }

                // The version moved while we were in flight (a POST in another
                // tab): this response predates it, and caching it would stamp
                // stale data as fresh. Refetch the sections still ours once, so
                // an invalidated reader is not left waiting for the next page.
                if (getCookie(VERSION_KEY) !== versionAtStart) {
                    const owned = names.filter((name) => sectionGen[name] === mine[name]);
                    if (retried) {
                        fail();
                    } else if (owned.length) {
                        await this.reload(owned, {}, true);
                    }
                    return;
                }

                const next: Sections = { ...this.sections };
                let changed = false;
                Object.keys(data).forEach((key) => {
                    if (key === 'messages') {
                        return;
                    }
                    // A newer request has since claimed this section: its
                    // response (whenever it lands) owns the section, not ours.
                    if (mine[key] !== undefined && sectionGen[key] !== mine[key]) {
                        return;
                    }
                    next[key] = data[key];
                    changed = true;
                });
                if (changed) {
                    this.sections = next; // reactive assignment → getters re-evaluate
                    writeStorage(next, versionAtStart);
                }
                clearInvalidated(names);
                // A 200 that omits a requested section gives the reader nothing either.
                fail(names.filter((name) => !(name in data)));
            } catch {
                // Network/parse failure: keep the current cached/default sections.
                fail();
            }
        },
    };
}

/** Read the server-rendered default section data island (cold-cache paint). */
function readDefaultSectionData(): Sections {
    const el = document.getElementById('nft-section-data');
    if (!el) {
        return {};
    }
    try {
        const parsed = JSON.parse(el.textContent || '{}');
        return parsed && typeof parsed === 'object' ? (parsed as Sections) : {};
    } catch {
        return {};
    }
}

/** localStorage flag holding the last-seen server auth state ('1' | '0'). */
const LOGIN_KEY = 'mage-customer-login';

/**
 * Reconcile the cached sections with the server's real auth state (the mechanism
 * Magento's customer-data.js calls invalidateCacheByCloseCookieSession). The
 * server renders isLoggedIn into #nft-globals — FPC-safe, since CONTEXT_AUTH is a
 * page-cache vary dimension. When it differs from the last-seen flag the visitor
 * logged in or out, so the cached private-content sections are stale: wipe them
 * (the init() reload then repaints the correct state). Direct localStorage (not
 * the consent-gated helper): without consent nothing is cached anyway, and this
 * boolean flag is functional, non-tracking state.
 */
function reconcileAuth(): void {
    const authNow = globals().isLoggedIn ? '1' : '0';
    let stored: string | null = null;
    try {
        stored = localStorage.getItem(LOGIN_KEY);
    } catch {
        return; // localStorage unavailable — sections refetch every page anyway.
    }
    if (stored !== authNow) {
        try {
            localStorage.setItem(LOGIN_KEY, authNow);
        } catch {
            // ignore — clearing below is the important part.
        }
        clearStorage();
    }
}

/**
 * @returns {boolean} The last-seen auth flag differs from this page's island. Reads only, so the
 *     page a reload brings in still reconciles (and clears) the cache itself.
 */
function authChanged(): boolean {
    try {
        const stored = localStorage.getItem(LOGIN_KEY);
        return stored !== null && stored !== (globals().isLoggedIn ? '1' : '0');
    } catch {
        return false;
    }
}

/** Drop the cached sections + stamps (on an auth-state change). */
function clearStorage(): void {
    try {
        localStorage.removeItem(STORAGE_KEY);
        localStorage.removeItem(TIMEOUT_KEY);
        localStorage.removeItem(VERSION_KEY);
    } catch {
        // localStorage unavailable — nothing cached to clear.
    }
}

/**
 * Invalidate the sections sections.xml maps to a submitting POST form's action, as core's
 * customer-data.js does. Only storage changes: the current page keeps painting what it holds.
 *
 * @param {SubmitEvent} event
 * @returns {void}
 */
function invalidateOnPost(event: SubmitEvent): void {
    const form = event.target;
    if (!(form instanceof HTMLFormElement)) {
        return;
    }
    // A submit button's formaction/formmethod re-target the form (the cart's Remove buttons do).
    const submitter = event.submitter;
    const method = submitter?.getAttribute('formmethod') || form.getAttribute('method') || '';
    if (!/post|put|delete/i.test(method)) {
        return;
    }
    // getAttribute, not form.action: an input named "action" shadows the property.
    const action = submitter?.getAttribute('formaction') || form.getAttribute('action') || '';
    invalidate(affectedSections(new URL(action, document.baseURI).href));
}

/**
 * The sections sections.xml invalidates for a URL: the first mapped action the route starts
 * with (or, for a `*` glob, matches whole), plus the `*` action's sections. Mirrors core's
 * section-config.js getAffectedSections.
 *
 * @param {string} url
 * @returns {string[]}
 */
export function affectedSections(url: string): string[] {
    const map = globals().sectionInvalidation;
    const base = globals().baseUrl;
    const route = (url.startsWith(base) ? url.slice(base.length) : url)
        .replace(/^\/?index\.php\/?/, '')
        .toLowerCase();
    const action = Object.keys(map).find((name) => {
        if (name.includes('*')) {
            const match = route.match(name.replace(/\*/g, '[^/]+') + '$');
            return match !== null && match[0] === route;
        }
        return route.indexOf(name) === 0;
    });
    return [...new Set([...(action ? map[action] : []), ...(map['*'] || [])])];
}

/**
 * Drop sections from the cache. A `*` drops them all. Header sections are also flagged, so the
 * next page neither paints them from the island's guest defaults nor skips the refetch.
 *
 * @param {string[]} names
 * @returns {void}
 */
function invalidate(names: string[]): void {
    if (!names.length) {
        return;
    }
    const all = names.includes('*');
    try {
        const cached = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null') as Sections | null;
        if (cached && typeof cached === 'object') {
            Object.keys(cached).forEach((name) => {
                if (all || names.includes(name)) {
                    delete cached[name];
                }
            });
            localStorage.setItem(STORAGE_KEY, JSON.stringify(cached));
        }
        const flagged = new Set(readInvalidated());
        HEADER_SECTIONS.forEach((name) => {
            if (all || names.includes(name)) {
                flagged.add(name);
            }
        });
        localStorage.setItem(INVALIDATION_KEY, JSON.stringify([...flagged]));
    } catch {
        // localStorage unavailable: nothing cached, sections refetch every page.
    }
}

/**
 * @returns {string[]} The header sections a POST invalidated and no reload has refilled yet.
 */
function readInvalidated(): string[] {
    try {
        const parsed = JSON.parse(localStorage.getItem(INVALIDATION_KEY) || '[]');
        return Array.isArray(parsed) ? parsed.filter((name) => HEADER_SECTIONS.includes(name)) : [];
    } catch {
        return [];
    }
}

/**
 * @param {string[]} names Sections a reload just refilled.
 * @returns {void}
 */
function clearInvalidated(names: string[]): void {
    const left = readInvalidated().filter((name) => !names.includes(name));
    try {
        if (left.length) {
            localStorage.setItem(INVALIDATION_KEY, JSON.stringify(left));
        } else {
            localStorage.removeItem(INVALIDATION_KEY);
        }
    } catch {
        // localStorage unavailable: nothing was flagged.
    }
}

/** Read cached sections from localStorage, ignoring an expired cache. */
function readStorage(): Sections {
    try {
        const raw = getItem(STORAGE_KEY);
        if (!raw) {
            return {};
        }
        const expiry = Number(getItem(TIMEOUT_KEY));
        if (expiry && Date.now() > expiry) {
            return {};
        }
        const parsed = JSON.parse(raw);
        return parsed && typeof parsed === 'object' ? (parsed as Sections) : {};
    } catch {
        return {};
    }
}

/**
 * Persist sections (minus transient `messages`) and refresh the TTL + store
 * stamps, stamping the private-content version the data was actually fetched
 * under (not whatever the cookie says at write time — T-15). Consent-gated via
 * the storage helper: when the visitor has not accepted cookies (restriction
 * mode on), the writes no-op and the store simply refetches per page.
 */
function writeStorage(sections: Sections, version: string): void {
    const persist: Sections = {};
    Object.keys(sections).forEach((key) => {
        if (key !== 'messages') {
            persist[key] = sections[key];
        }
    });
    setItem(STORAGE_KEY, JSON.stringify(persist));
    setItem(TIMEOUT_KEY, String(Date.now() + LIFETIME_MS));
    setItem(VERSION_KEY, version);
    setItem(STORE_KEY, globals().storeCode);
}

/** True when the cache must be refreshed from the server. */
function isStale(): boolean {
    // Cold cache — nothing stored yet.
    if (!safeLocalGet(STORAGE_KEY)) {
        return true;
    }
    // Server advanced the private-content version (login, add-to-cart, ...).
    const cookieVersion = getCookie(VERSION_KEY);
    if (cookieVersion && cookieVersion !== safeLocalGet(VERSION_KEY)) {
        return true;
    }
    // Store view changed since the cache was written (per-store cart/customer).
    if (globals().storeCode !== safeLocalGet(STORE_KEY)) {
        return true;
    }
    // TTL expired.
    const expiry = Number(safeLocalGet(TIMEOUT_KEY));
    return expiry > 0 && Date.now() > expiry;
}

/** Dispatch nft-message toasts for a messages section (or a fallback). */
function flashMessages(section: Section | undefined, fallback?: string): void {
    const raw = section && Array.isArray((section as { messages?: unknown }).messages)
        ? (section as { messages: Array<{ type?: string; text?: string }> }).messages
        : [];
    if (raw.length) {
        raw.forEach((message) => {
            if (message && message.text) {
                dispatchMessage(message.type || 'success', message.text);
            }
        });
    } else if (fallback) {
        dispatchMessage('success', fallback);
    }
}

function dispatchMessage(type: string, text: string): void {
    window.dispatchEvent(new CustomEvent('nft-message', { detail: { type, text } }));
}

function getCookie(name: string): string {
    const escaped = name.replace(/([.*+?^${}()|[\]\\])/g, '\\$1');
    const match = document.cookie.match(new RegExp('(?:^|; )' + escaped + '=([^;]*)'));
    return match ? decodeURIComponent(match[1]) : '';
}

function safeLocalGet(key: string): string {
    return getItem(key) || '';
}
