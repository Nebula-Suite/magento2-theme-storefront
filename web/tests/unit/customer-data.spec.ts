/**
 * customer-data store regressions: T-15 (response ordering / stale cache
 * stamps), T-13 section half (island-derived section URL) and T-10/T-27
 * (flash messages come from the server island, success only on success).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

interface FetchCall {
    url: string;
    init: RequestInit;
    resolve(sections: Record<string, unknown>, ok?: boolean, status?: number): void;
    reject(err: unknown): void;
}

let calls: FetchCall[];

function setCookie(name: string, value: string) {
    document.cookie = `${name}=${encodeURIComponent(value)}`;
}

/** Island + fetch stub + fresh module graph (globals() memoises the island). */
async function setup(globalsJson: Record<string, unknown> = {}) {
    localStorage.clear();
    document.body.innerHTML = '';
    const island = document.createElement('script');
    island.id = 'nft-globals';
    island.type = 'application/json';
    island.textContent = JSON.stringify(globalsJson);
    document.body.append(island);

    calls = [];
    vi.stubGlobal('fetch', vi.fn((url: string, init: RequestInit) => {
        return new Promise((resolve, reject) => {
            calls.push({
                url,
                init,
                resolve: (sections, ok = true, status = 200) => resolve({
                    ok,
                    status,
                    json: () => Promise.resolve(sections),
                } as Response),
                reject,
            });
        });
    }));

    vi.resetModules();
    const customerData = (await import('../../ts/store/customer-data')).default;
    return customerData();
}

/** Wait for pending promise chains without real time passing. */
const settle = () => new Promise((r) => setTimeout(r, 0));

beforeEach(() => {
    // Neutralise cookies from earlier tests (jsdom keeps document.cookie).
    setCookie('private_content_version', 'v1');
});

afterEach(() => {
    vi.unstubAllGlobals();
});

describe('response ordering (T-15)', () => {
    it('an older response landing last cannot overwrite newer section state', async () => {
        const store = await setup();
        store.sections = {};

        const first = store.reload(['cart']);
        const second = store.reload(['cart']);
        expect(calls).toHaveLength(2);

        // Newest resolves first with the up-to-date count…
        calls[1].resolve({ cart: { summary_count: 2 } });
        await settle();
        expect(store.get('cart')).toEqual({ summary_count: 2 });

        // …then the older request resolves with the stale count.
        calls[0].resolve({ cart: { summary_count: 1 } });
        await settle();
        await Promise.all([first, second]);

        expect(store.get('cart')).toEqual({ summary_count: 2 });
        expect(JSON.parse(localStorage.getItem('mage-cache-storage') || '{}').cart)
            .toEqual({ summary_count: 2 });
    });

    it('a superseded response for one section does not discard other sections', async () => {
        const store = await setup();
        store.sections = {};

        const first = store.reload(['cart', 'customer']);
        const second = store.reload(['cart']);

        // The newer cart-only request wins for cart…
        calls[1].resolve({ cart: { summary_count: 2 } });
        await settle();
        // …but the older request is still the latest word on `customer`.
        calls[0].resolve({ cart: { summary_count: 1 }, customer: { firstname: 'Ada' } });
        await settle();
        await Promise.all([first, second]);

        expect(store.get('cart')).toEqual({ summary_count: 2 });
        expect(store.get('customer')).toEqual({ firstname: 'Ada' });
    });

    it('discards a response when the private-content version moved mid-flight', async () => {
        setCookie('private_content_version', 'v1');
        const store = await setup();
        store.sections = { cart: { summary_count: 5 } };

        const inflight = store.reload(['cart']);
        // A POST in another tab bumps the version while our request is in flight.
        setCookie('private_content_version', 'v2');
        calls[0].resolve({ cart: { summary_count: 1 } });
        await settle();

        expect(store.get('cart')).toEqual({ summary_count: 5 });
        expect(localStorage.getItem('mage-cache-storage')).toBeNull();
        expect(localStorage.getItem('private_content_version')).toBeNull();

        calls[1].resolve({ cart: { summary_count: 2 } });
        await inflight;
    });

    it('stamps the cache with the version the data was fetched under', async () => {
        setCookie('private_content_version', 'v3');
        const store = await setup();
        store.sections = {};

        const inflight = store.reload(['cart']);
        calls[0].resolve({ cart: { summary_count: 1 } });
        await inflight;

        expect(localStorage.getItem('private_content_version')).toBe('v3');
        expect(JSON.parse(localStorage.getItem('mage-cache-storage') || '{}').cart)
            .toEqual({ summary_count: 1 });
    });
});

describe('section URL (T-13)', () => {
    it('derives the section-load URL from the island base URL', async () => {
        const store = await setup({ baseUrl: 'https://example.test/shop/' });
        const inflight = store.reload(['cart']);
        expect(calls[0].url).toBe('https://example.test/shop/customer/section/load/?sections=cart');
        calls[0].resolve({});
        await inflight;
    });
});

describe('flash messages (T-10 / T-27)', () => {
    function lastMessage(events: CustomEvent[]) {
        return events.length ? events[events.length - 1].detail : null;
    }

    it('surfaces the server message when one is returned', async () => {
        const store = await setup();
        const events: CustomEvent[] = [];
        window.addEventListener('nft-message', (e) => events.push(e as CustomEvent));

        const inflight = store.reload(['cart'], { flashMessages: true, fallbackMessage: 'Fallback.' });
        calls[0].resolve({
            cart: {},
            messages: { messages: [{ type: 'success', text: 'Du hast das Produkt in den Warenkorb gelegt.' }] },
        });
        await inflight;

        expect(lastMessage(events)).toEqual({
            type: 'success',
            text: 'Du hast das Produkt in den Warenkorb gelegt.',
        });
    });

    it('falls back to the provided message on an empty messages section', async () => {
        const store = await setup();
        const events: CustomEvent[] = [];
        window.addEventListener('nft-message', (e) => events.push(e as CustomEvent));

        const inflight = store.reload(['cart'], { flashMessages: true, fallbackMessage: 'Ins Körbchen.' });
        calls[0].resolve({ cart: {} });
        await inflight;

        expect(lastMessage(events)).toEqual({ type: 'success', text: 'Ins Körbchen.' });
    });

    it('still surfaces the fallback when the section load itself fails', async () => {
        // The caller only reloads after an OK POST, so the add succeeded even
        // when the follow-up section load 500s: feedback must not go missing.
        const store = await setup();
        const events: CustomEvent[] = [];
        window.addEventListener('nft-message', (e) => events.push(e as CustomEvent));

        const inflight = store.reload(['cart'], { flashMessages: true, fallbackMessage: 'Toegevoegd.' });
        calls[0].resolve({}, false, 500);
        await inflight;

        expect(lastMessage(events)).toEqual({ type: 'success', text: 'Toegevoegd.' });
    });

    it('wires the island i18n as the cart-updated fallback message', async () => {
        const store = await setup({ i18n: { addedToCart: 'Lagt i handlekurven.' } });
        const events: CustomEvent[] = [];
        window.addEventListener('nft-message', (e) => events.push(e as CustomEvent));

        store.init();
        // init() may issue its own reload on a cold cache; answer it first.
        for (const call of calls.splice(0)) {
            call.resolve({});
        }
        await settle();

        window.dispatchEvent(new CustomEvent('nft-cart-updated'));
        expect(calls).toHaveLength(1);
        calls[0].resolve({ cart: {} });
        await settle();

        expect(lastMessage(events)).toEqual({ type: 'success', text: 'Lagt i handlekurven.' });
    });
});

/**
 * init(): the island seed, the warm-cache overlay, and every way the cache
 * goes stale (cold, version bump, TTL expiry, store switch, auth flip). The
 * fetch stub records synchronously, so `calls` right after init() says
 * whether the store judged the cache stale.
 */
describe('init and cache staleness', () => {
    /** A warm, matching cache for the default (guest, storeCode '') globals. */
    function warmCache(sections: Record<string, unknown>, version = 'v1') {
        localStorage.setItem('mage-customer-login', '0');
        localStorage.setItem('mage-cache-storage', JSON.stringify(sections));
        localStorage.setItem('mage-cache-timeout', String(Date.now() + 3600_000));
        localStorage.setItem('private_content_version', version);
        localStorage.setItem('last_visited_store', '');
        setCookie('private_content_version', version);
    }

    function seedIsland(json: string) {
        const island = document.createElement('script');
        island.id = 'nft-section-data';
        island.type = 'application/json';
        island.textContent = json;
        document.body.append(island);
    }

    it('makes no request on a warm, current cache', async () => {
        const store = await setup();
        warmCache({ cart: { summary_count: 7 } });
        store.init();
        expect(calls).toHaveLength(0);
        expect(store.get('cart')).toEqual({ summary_count: 7 });
    });

    it('fetches on a cold cache', async () => {
        const store = await setup();
        localStorage.setItem('mage-customer-login', '0');
        store.init();
        expect(calls).toHaveLength(1);
        calls[0].resolve({});
        await settle();
    });

    it('fetches when the private-content version moved since the cache was written', async () => {
        const store = await setup();
        warmCache({ cart: { summary_count: 7 } }, 'v1');
        setCookie('private_content_version', 'v2');
        store.init();
        expect(calls).toHaveLength(1);
        calls[0].resolve({});
        await settle();
    });

    it('drops an expired cache and refetches', async () => {
        const store = await setup();
        warmCache({ cart: { summary_count: 7 } });
        localStorage.setItem('mage-cache-timeout', String(Date.now() - 1));
        store.init();
        expect(store.get('cart')).toEqual({});
        expect(calls).toHaveLength(1);
        calls[0].resolve({});
        await settle();
    });

    it('fetches when the store view changed since the cache was written', async () => {
        const store = await setup();
        warmCache({ cart: { summary_count: 7 } });
        localStorage.setItem('last_visited_store', 'de');
        store.init();
        expect(calls).toHaveLength(1);
        calls[0].resolve({});
        await settle();
    });

    it('wipes the cached sections when the server auth state flipped', async () => {
        // A GET logout bumps no version, so the flag comparison is the only
        // thing standing between the header and a stale signed-in name.
        const store = await setup();
        warmCache({ customer: { firstname: 'Ada' } });
        localStorage.setItem('mage-customer-login', '1');
        store.init();
        expect(store.get('customer')).toEqual({});
        expect(localStorage.getItem('mage-cache-storage')).toBeNull();
        expect(calls).toHaveLength(1);
        calls[0].resolve({});
        await settle();
    });

    it('seeds structural defaults from the server island', async () => {
        const store = await setup();
        localStorage.setItem('mage-customer-login', '0');
        seedIsland('{"cart":{"summary_count":0},"customer":{}}');
        store.init();
        expect(store.get('cart')).toEqual({ summary_count: 0 });
        for (const call of calls.splice(0)) {
            call.resolve({});
        }
        await settle();
    });

    it('overlays the warm cache over the island defaults', async () => {
        const store = await setup();
        warmCache({ cart: { summary_count: 3 } });
        seedIsland('{"cart":{"summary_count":0},"customer":{}}');
        store.init();
        expect(store.get('cart')).toEqual({ summary_count: 3 });
        expect(store.get('customer')).toEqual({});
    });

    it('treats a malformed island as no defaults', async () => {
        const store = await setup();
        warmCache({ cart: { summary_count: 3 } });
        seedIsland('{not json');
        store.init();
        expect(store.get('cart')).toEqual({ summary_count: 3 });
    });

    it('reloads the header sections on reload-customer-section-data', async () => {
        const store = await setup();
        warmCache({});
        store.init();
        expect(calls).toHaveLength(0);
        window.dispatchEvent(new CustomEvent('reload-customer-section-data'));
        // Stores init()ed by earlier tests in this file also listen; the
        // assertion is that at least one reload hit the section endpoint.
        expect(calls.length).toBeGreaterThanOrEqual(1);
        expect(calls[calls.length - 1].url).toContain(
            'customer/section/load/?sections=cart,customer,wishlist,compare-products');
        for (const call of calls.splice(0)) {
            call.resolve({});
        }
        await settle();
    });

    it('get() shields the components from a non-object section', async () => {
        const store = await setup();
        store.sections = { cart: 'gone wrong' as unknown as Record<string, unknown> };
        expect(store.get('cart')).toEqual({});
        expect(store.get('never-fetched')).toEqual({});
    });
});

describe('POST invalidation (#489)', () => {
    const base = 'https://shop.test/';
    const sectionInvalidation = {
        'checkout/cart/delete': ['cart', 'checkout-data'],
        'checkout/cart/add': ['cart'],
        'wishlist/index/*': ['wishlist'],
        'customer/account/loginpost': ['*'],
        '*': ['messages'],
    };

    function warm() {
        localStorage.setItem('mage-customer-login', '0');
        localStorage.setItem('mage-cache-storage', JSON.stringify({
            cart: { summary_count: 2, items: [{}, {}] },
            customer: { firstname: 'Ann' },
            'checkout-data': { x: 1 },
        }));
        localStorage.setItem('mage-cache-timeout', String(Date.now() + 3600_000));
        localStorage.setItem('private_content_version', 'v1');
        localStorage.setItem('last_visited_store', '');
    }

    function submit(attrs: Record<string, string>, submitterAttrs: Record<string, string> = {}) {
        const form = document.createElement('form');
        Object.entries(attrs).forEach(([k, v]) => form.setAttribute(k, v));
        const button = document.createElement('button');
        Object.entries(submitterAttrs).forEach(([k, v]) => button.setAttribute(k, v));
        form.append(button);
        document.body.append(form);
        form.addEventListener('submit', (e) => e.preventDefault());
        form.dispatchEvent(new SubmitEvent('submit', { bubbles: true, cancelable: true, submitter: button }));
    }

    const cached = () => JSON.parse(localStorage.getItem('mage-cache-storage') || '{}');
    const flagged = () => JSON.parse(localStorage.getItem('mage-cache-storage-section-invalidation') || '[]');

    it('maps an action URL the way core section-config.js does', async () => {
        await setup({ baseUrl: base, sectionInvalidation });
        const { affectedSections } = await import('../../ts/store/customer-data');
        expect(affectedSections(base + 'checkout/cart/add/uenc/abc/product/1/'))
            .toEqual(['cart', 'messages']);
        expect(affectedSections(base + 'index.php/Checkout/Cart/Delete/')).toEqual(['cart', 'checkout-data', 'messages']);
        expect(affectedSections(base + 'wishlist/index/remove')).toEqual(['wishlist', 'messages']);
        expect(affectedSections(base + 'wishlist/index/remove/extra')).toEqual(['messages']);
        expect(affectedSections(base + 'contact/index/post')).toEqual(['messages']);
    });

    it('a POST to a mapped action drops the cached section and flags it', async () => {
        const store = await setup({ baseUrl: base, sectionInvalidation });
        warm();
        store.init();
        expect(calls).toHaveLength(0);

        submit({ method: 'post', action: base + 'checkout/cart/updatePost' }, { formaction: base + 'checkout/cart/delete' });

        expect(cached()).toEqual({ customer: { firstname: 'Ann' } });
        expect(flagged()).toEqual(['cart']);
        // The page that posted keeps painting what it holds.
        expect(store.get('cart')).toEqual({ summary_count: 2, items: [{}, {}] });
    });

    it('the next page paints no cart instead of the island default, then refetches it', async () => {
        let store = await setup({ baseUrl: base, sectionInvalidation });
        warm();
        store.init();
        submit({ method: 'post', action: base + 'checkout/cart/delete' });

        store = await setup({ baseUrl: base, sectionInvalidation });
        localStorage.setItem('mage-cache-storage', JSON.stringify({ customer: { firstname: 'Ann' } }));
        localStorage.setItem('mage-cache-timeout', String(Date.now() + 3600_000));
        localStorage.setItem('mage-customer-login', '0');
        localStorage.setItem('private_content_version', 'v1');
        localStorage.setItem('last_visited_store', '');
        localStorage.setItem('mage-cache-storage-section-invalidation', '["cart"]');
        const island = document.createElement('script');
        island.id = 'nft-section-data';
        island.type = 'application/json';
        island.textContent = '{"cart":{"summary_count":0,"items":[]}}';
        document.body.append(island);

        store.init();
        expect(store.get('cart')).toEqual({});
        expect(calls).toHaveLength(1);

        calls[0].resolve({ cart: { summary_count: 1, items: [{}] } });
        await settle();
        expect(store.get('cart')).toEqual({ summary_count: 1, items: [{}] });
        expect(flagged()).toEqual([]);
    });

    it('a * mapping drops every cached section', async () => {
        const store = await setup({ baseUrl: base, sectionInvalidation });
        warm();
        store.init();
        submit({ method: 'post', action: base + 'customer/account/loginPost/' });
        expect(cached()).toEqual({});
        expect(flagged()).toEqual(['cart', 'customer', 'wishlist', 'compare-products']);
    });

    it('ignores a GET form', async () => {
        const store = await setup({ baseUrl: base, sectionInvalidation });
        warm();
        store.init();
        submit({ method: 'get', action: base + 'checkout/cart/delete' });
        expect(cached().cart).toBeDefined();
        expect(flagged()).toEqual([]);
    });
});

describe('failed reload (#494)', () => {
    it('marks the sections of a failed load', async () => {
        const store = await setup();
        const inflight = store.reload(['cart']);
        calls[0].resolve({}, false, 500);
        await inflight;
        expect(store.failed).toEqual(['cart']);
    });

    it('marks them on a network error too', async () => {
        const store = await setup();
        const inflight = store.reload(['cart']);
        calls[0].reject(new TypeError('offline'));
        await inflight;
        expect(store.failed).toEqual(['cart']);
    });

    it('clears the mark when the next load starts, and keeps it clear on success', async () => {
        const store = await setup();
        const first = store.reload(['cart']);
        calls[0].resolve({}, false, 500);
        await first;

        const second = store.reload(['cart']);
        expect(store.failed).toEqual([]);
        calls[1].resolve({ cart: { items: [] } });
        await second;
        expect(store.failed).toEqual([]);
    });

    it('marks a requested section the 200 response leaves out (#542)', async () => {
        const store = await setup();
        const inflight = store.reload(['cart', 'customer']);
        calls[0].resolve({ customer: {} });
        await inflight;
        expect(store.failed).toEqual(['cart']);
    });

    it('a superseded load failing does not mark a section a newer load owns', async () => {
        const store = await setup();
        const first = store.reload(['cart']);
        const second = store.reload(['cart']);
        calls[0].reject(new TypeError('offline'));
        await first;
        expect(store.failed).toEqual([]);
        calls[1].resolve({ cart: { items: [] } });
        await second;
    });
});

describe('version moved mid-flight (#538)', () => {
    it('refetches the section under the new version', async () => {
        const store = await setup();
        store.sections = {};

        const inflight = store.reload(['cart']);
        setCookie('private_content_version', 'v2');
        calls[0].resolve({ cart: { summary_count: 1 } });
        await settle();
        expect(calls).toHaveLength(2);
        expect(calls[1].url).toContain('sections=cart');

        calls[1].resolve({ cart: { summary_count: 2 } });
        await inflight;
        expect(store.get('cart')).toEqual({ summary_count: 2 });
        expect(localStorage.getItem('private_content_version')).toBe('v2');
        expect(store.failed).toEqual([]);
    });

    it('marks the section failed when the version moves again during the refetch', async () => {
        const store = await setup();
        const inflight = store.reload(['cart']);
        setCookie('private_content_version', 'v2');
        calls[0].resolve({ cart: { summary_count: 1 } });
        await settle();
        setCookie('private_content_version', 'v3');
        calls[1].resolve({ cart: { summary_count: 2 } });
        await inflight;

        expect(calls).toHaveLength(2);
        expect(store.failed).toEqual(['cart']);
    });

    it('leaves a section a newer load owns to that load', async () => {
        const store = await setup();
        const first = store.reload(['cart', 'customer']);
        const second = store.reload(['cart']);
        setCookie('private_content_version', 'v2');
        calls[0].resolve({ cart: { summary_count: 1 }, customer: { firstname: 'Ada' } });
        await settle();
        expect(calls).toHaveLength(3);
        expect(calls[2].url).toContain('sections=customer');
        expect(calls[2].url).not.toContain('cart');

        calls[2].resolve({ customer: { firstname: 'Ada' } });
        await first;
        calls[1].resolve({ cart: { summary_count: 2 } });
        await settle();
        calls[3].resolve({ cart: { summary_count: 2 } });
        await second;
        expect(calls).toHaveLength(4);
        expect(store.get('cart')).toEqual({ summary_count: 2 });
        expect(store.get('customer')).toEqual({ firstname: 'Ada' });
    });
});
