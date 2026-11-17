/**
 * NFT consent-aware storage (M3).
 *
 * When Magento cookie-restriction (GDPR) mode is on, client-side storage writes
 * must wait until the visitor consents; when it is off, writes are always
 * allowed. Reads are never gated (reading existing storage sets nothing). This
 * is the NFT counterpart of Hyvä's consent-deferring hyva.getCookie/setCookie.
 *
 * Route every localStorage WRITE in the theme through setItem/removeItem so a
 * single policy governs the dark-mode preference, recently-viewed list, and the
 * customerData section cache. `cookieRestrictionMode` comes from #nft-globals;
 * consent is Magento's `user_allowed_save_cookie` cookie (set by the cookie
 * notice), so this stays in sync with the server's own gating.
 *
 * Categories (Siteation/nebula-frontend#952): a write names the consent category
 * it belongs to. When a consent module exposes `window.nebulaConsent` (the
 * nebula/magento2-cookie-consent package does), a non-necessary category needs
 * that module's per-category choice. Without such a module every category falls
 * back to the single gate above, so the theme behaves exactly as before. The
 * module is optional: nothing here imports it, and its script runs before
 * DOMContentLoaded, when the theme's components start.
 */
import { globals } from './globals';

/** The cookie categories a visitor can be asked about. Necessary is always allowed once answered. */
export type ConsentCategory = 'necessary' | 'preferences' | 'statistics' | 'marketing';

/** What the theme needs from a consent module; nothing more is assumed about it. */
interface ConsentProvider {
    choices(): Partial<Record<Exclude<ConsentCategory, 'necessary'>, boolean>>;
}

declare global {
    interface Window {
        nebulaConsent?: ConsentProvider;
    }
}

const CONSENT_COOKIE = 'user_allowed_save_cookie';

/**
 * The parsed consent map, or null when the cookie is absent or malformed.
 * Magento stores a JSON object keyed by website id ({"1":1}); anything else —
 * bad JSON, an array, a scalar — reads as "no consent recorded" (issue #55).
 * One parser for the storage gate and the cookie notice.
 */
export function consentMap(): Record<string, unknown> | null {
    const prefix = CONSENT_COOKIE + '=';
    const raw = document.cookie.split('; ').find((c) => c.startsWith(prefix));
    if (!raw) {
        return null;
    }
    try {
        const parsed = JSON.parse(decodeURIComponent(raw.slice(prefix.length)));
        return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null;
    } catch {
        return null;
    }
}

/**
 * True when the visitor consented on THIS website. The cookie's mere existence
 * is not consent: websites sharing a cookie domain share the cookie, and the
 * map may carry another website's id, or an empty object from a dismissal.
 */
export function hasConsent(): boolean {
    const map = consentMap();
    if (!map) {
        return false;
    }
    const entry = map[String(globals().websiteId)];
    return entry === 1 || entry === '1';
}

/** The consent module's API, or null when none is installed or it is switched off. */
function provider(): ConsentProvider | null {
    const api = window.nebulaConsent;
    return api && typeof api.choices === 'function' ? api : null;
}

/**
 * True when client-side storage/cookie writes of `category` are permitted right
 * now. With a consent module, a non-necessary category needs the visitor's own
 * yes for it, whatever the restriction mode.
 */
export function storageAllowed(category: ConsentCategory = 'necessary'): boolean {
    const api = provider();
    if (api && category !== 'necessary') {
        try {
            return api.choices()[category] === true;
        } catch {
            return false;
        }
    }
    if (!globals().cookieRestrictionMode) {
        return true;
    }
    return hasConsent();
}

export function setItem(key: string, value: string, category: ConsentCategory = 'necessary'): void {
    if (!storageAllowed(category)) {
        return;
    }
    try {
        localStorage.setItem(key, value);
    } catch {
        // Storage unavailable/full (e.g. private mode): stay in-memory.
    }
}

export function getItem(key: string): string | null {
    try {
        return localStorage.getItem(key);
    } catch {
        return null;
    }
}

export function removeItem(key: string): void {
    try {
        localStorage.removeItem(key);
    } catch {
        // Nothing to do if storage is unavailable.
    }
}

/**
 * Run `cb` now if storage of `category` is allowed, else once it is. Without a
 * consent module the event means "granted", as before. A consent module fires it
 * on every save, a refusal too, so then each event re-checks and the callback
 * waits for a save that allows its category.
 */
export function onConsent(cb: () => void, category: ConsentCategory = 'necessary'): void {
    if (storageAllowed(category)) {
        cb();
        return;
    }
    const listener = (): void => {
        if (!provider() || storageAllowed(category)) {
            window.removeEventListener('nft-consent-granted', listener);
            cb();
        }
    };
    window.addEventListener('nft-consent-granted', listener);
}
