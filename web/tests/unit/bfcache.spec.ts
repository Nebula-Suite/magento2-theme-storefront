/**
 * Back/forward cache restore (Siteation/nebula-frontend#1104): on `pageshow` with `persisted`,
 * the page reloads after a login or logout, otherwise repaints or refetches the header sections,
 * re-syncs the form key, closes open panels and announces the restore.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

let fetchMock: ReturnType<typeof vi.fn>;
let reload: ReturnType<typeof vi.fn>;
let restores: CustomEvent[];
/** Window listeners each boot adds, removed after the test so restores never stack. */
let added: Array<[string, EventListenerOrEventListenerObject]>;

function setCookie(name: string, value: string): void {
    document.cookie = `${name}=${encodeURIComponent(value)}; path=/`;
}

/** Render a page, start the store and the restore listener as core.ts does. */
async function boot(globalsJson: Record<string, unknown> = {}): Promise<void> {
    document.body.innerHTML = `
        <script id="nft-globals" type="application/json">${JSON.stringify({
            bfcacheRestore: true,
            storeCode: 'default',
            ...globalsJson,
        })}</script>
        <header><details open><summary>Search</summary></details></header>
        <main><details open><summary>Details</summary></details></main>
        <dialog id="panel"></dialog>
        <form><input type="hidden" name="form_key" value="baked"></form>`;
    document.querySelector<HTMLDialogElement>('#panel')!.setAttribute('open', '');

    vi.resetModules();
    const add = window.addEventListener.bind(window);
    vi.spyOn(window, 'addEventListener').mockImplementation((type, listener, options) => {
        added.push([type, listener]);
        add(type, listener, options);
    });
    const store = (await import('../../ts/store/customer-data')).default();
    store.init();
    window.Alpine = { version: '3', data: () => undefined, store: () => store };
    (await import('../../ts/bfcache')).default();
    vi.mocked(window.addEventListener).mockRestore();
    fetchMock.mockClear();
}

function pageshow(persisted: boolean): void {
    window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted }));
}

/** Leave the page with a fresh, current cache, as a visit that synced its sections does. */
function warmCache(version: string): void {
    setCookie('private_content_version', version);
    localStorage.setItem('mage-cache-storage', JSON.stringify({ cart: { summary_count: 1 } }));
    localStorage.setItem('mage-cache-timeout', String(Date.now() + 3600_000));
    localStorage.setItem('private_content_version', version);
    localStorage.setItem('last_visited_store', 'default');
}

const onRestore = (event: Event) => restores.push(event as CustomEvent);

beforeEach(() => {
    localStorage.clear();
    localStorage.setItem('mage-customer-login', '0');
    warmCache('v1');
    setCookie('form_key', 'CookieKey12345678');
    restores = [];
    added = [];
    // jsdom has no HTMLDialogElement.close().
    HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
        this.removeAttribute('open');
    };
    reload = vi.fn();
    vi.stubGlobal('location', { ...window.location, reload });
    fetchMock = vi.fn(() => Promise.resolve({
        ok: true,
        status: 200,
        json: () => Promise.resolve({ cart: { summary_count: 3 } }),
    } as Response));
    vi.stubGlobal('fetch', fetchMock);
    window.addEventListener('nft-bfcache-restore', onRestore);
});

afterEach(() => {
    window.removeEventListener('nft-bfcache-restore', onRestore);
    added.forEach(([type, listener]) => window.removeEventListener(type, listener));
    vi.unstubAllGlobals();
});

describe('a normal page show', () => {
    it('does nothing when the page was not restored', async () => {
        await boot();
        pageshow(false);
        expect(restores).toHaveLength(0);
        expect(fetchMock).not.toHaveBeenCalled();
        expect(document.querySelector<HTMLInputElement>('input[name="form_key"]')!.value).toBe('baked');
    });

    it('does nothing when the store has the setting off', async () => {
        await boot({ bfcacheRestore: false });
        pageshow(true);
        expect(restores).toHaveLength(0);
    });
});

describe('a restore', () => {
    it('reloads the page when the visitor logged in since it was rendered', async () => {
        await boot({ isLoggedIn: false });
        localStorage.setItem('mage-customer-login', '1');
        pageshow(true);
        expect(reload).toHaveBeenCalledOnce();
        expect(restores).toHaveLength(0);
    });

    it('refetches the header sections after a post moved the version, and reports both versions', async () => {
        await boot();
        setCookie('private_content_version', 'v2');
        pageshow(true);
        expect(reload).not.toHaveBeenCalled();
        expect(fetchMock).toHaveBeenCalledOnce();
        expect(String(fetchMock.mock.calls[0][0])).toContain('customer/section/load');
        expect(restores[0].detail).toEqual({ previousVersion: 'v1', version: 'v2' });
    });

    it('repaints from a cache another page already refreshed, without fetching', async () => {
        await boot();
        const store = window.Alpine.store('customerData') as { get(name: string): unknown };
        warmCache('v2');
        localStorage.setItem('mage-cache-storage', JSON.stringify({ cart: { summary_count: 5 } }));
        pageshow(true);
        expect(fetchMock).not.toHaveBeenCalled();
        expect(store.get('cart')).toEqual({ summary_count: 5 });
    });

    it('refetches a section a post invalidated', async () => {
        await boot();
        localStorage.setItem('mage-cache-storage-section-invalidation', JSON.stringify(['cart']));
        pageshow(true);
        expect(fetchMock).toHaveBeenCalledOnce();
    });

    it('re-syncs the form key from its cookie', async () => {
        await boot();
        setCookie('form_key', 'NewSessionKey123');
        pageshow(true);
        expect(document.querySelector<HTMLInputElement>('input[name="form_key"]')!.value)
            .toBe('NewSessionKey123');
    });

    it('closes open dialogs and header disclosures, and leaves content disclosures alone', async () => {
        await boot();
        const dialog = document.querySelector<HTMLDialogElement>('#panel')!;
        pageshow(true);
        expect(dialog.hasAttribute('open')).toBe(false);
        expect(document.querySelector('header details')!.hasAttribute('open')).toBe(false);
        expect(document.querySelector('main details')!.hasAttribute('open')).toBe(true);
    });
});
