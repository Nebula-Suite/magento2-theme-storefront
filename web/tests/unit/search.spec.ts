/**
 * Regressions for the search autocomplete: request ordering (abort + generation
 * guard, T-14), the island-derived endpoint (T-13), and the circuit breaker that
 * stops the component retrying an endpoint that is blocked or missing.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

interface FetchCall {
    url: string;
    init: RequestInit;
    resolve(items: Array<Record<string, unknown>>): void;
    fail(status: number): void;
    reject(err: unknown): void;
    aborted(): boolean;
}

let calls: FetchCall[];

/** Set the #nft-globals island, stub fetch, and import a fresh search(). */
async function setup(globalsJson: Record<string, unknown> = {}) {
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
                resolve: (items) => resolve({
                    ok: true,
                    status: 200,
                    json: () => Promise.resolve({ items }),
                } as Response),
                // What a WAF rule or a removed route actually returns: a status
                // the component must treat as failure before it reaches json().
                fail: (status) => resolve({
                    ok: false,
                    status,
                    json: () => Promise.reject(new SyntaxError('Unexpected token <')),
                } as unknown as Response),
                reject,
                aborted: () => !!(init.signal && init.signal.aborted),
            });
        });
    }));

    // globals() memoises the island, so each test needs a fresh module graph.
    vi.resetModules();
    const search = (await import('../../ts/components/search')).default;
    return search();
}

function type(component: { query: string; onInput(): void }, q: string) {
    component.query = q;
    component.onInput();
}

function product(name: string, price = '$10.00') {
    return { name, url: `https://example.test/${name}`, image: `/media/${name}.jpg`, price };
}

const abortError = () => new DOMException('The operation was aborted.', 'AbortError');

beforeEach(() => {
    vi.useFakeTimers();
});

afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
});

describe('request ordering (T-14)', () => {
    it('aborts the in-flight request when a newer query fires', async () => {
        const c = await setup();
        type(c, 'shi');
        await vi.advanceTimersByTimeAsync(250);
        type(c, 'shirt');
        await vi.advanceTimersByTimeAsync(250);
        expect(calls).toHaveLength(2);
        expect(calls[0].aborted()).toBe(true);
        expect(calls[1].aborted()).toBe(false);
    });

    it('keeps the newest results when an older response lands last', async () => {
        const c = await setup();
        type(c, 'shi');
        await vi.advanceTimersByTimeAsync(250);
        type(c, 'shirt');
        await vi.advanceTimersByTimeAsync(250);

        calls[1].resolve([product('red-shirt')]);
        await vi.runAllTimersAsync();
        expect(c.results.map((r) => r.name)).toEqual(['red-shirt']);

        // The older request resolves late (a fetch that outran its abort).
        calls[0].resolve([product('shiny-thing')]);
        await vi.runAllTimersAsync();
        expect(c.results.map((r) => r.name)).toEqual(['red-shirt']);
        expect(c.open).toBe(true);
        expect(c.loading).toBe(false);
    });

    it('does not blank the dropdown when a cancelled request rejects', async () => {
        const c = await setup();
        type(c, 'shirt');
        await vi.advanceTimersByTimeAsync(250);
        calls[0].resolve([product('red-shirt')]);
        await vi.runAllTimersAsync();
        expect(c.open).toBe(true);

        type(c, 'shirts');
        await vi.advanceTimersByTimeAsync(250);
        type(c, 'shirts r');
        await vi.advanceTimersByTimeAsync(250);
        calls[1].reject(abortError());
        await vi.runAllTimersAsync();

        // The abort of the middle request must not clear the visible results.
        expect(c.results.map((r) => r.name)).toEqual(['red-shirt']);
        expect(c.open).toBe(true);

        calls[2].resolve([product('red-shirt-relaxed')]);
        await vi.runAllTimersAsync();
        expect(c.results.map((r) => r.name)).toEqual(['red-shirt-relaxed']);
    });

    it('a late response cannot reopen a dropdown closed by a short query', async () => {
        const c = await setup();
        type(c, 'shirt');
        await vi.advanceTimersByTimeAsync(250);
        type(c, 'sh'); // below MIN_CHARS: close + abort
        expect(c.open).toBe(false);

        calls[0].resolve([product('red-shirt')]);
        await vi.runAllTimersAsync();
        expect(c.results).toEqual([]);
        expect(c.open).toBe(false);
        expect(c.loading).toBe(false);
    });

    it('a genuine failure of the current request closes the dropdown', async () => {
        const c = await setup();
        type(c, 'shirt');
        await vi.advanceTimersByTimeAsync(250);
        calls[0].reject(new TypeError('network down'));
        await vi.runAllTimersAsync();
        expect(c.results).toEqual([]);
        expect(c.open).toBe(false);
        expect(c.loading).toBe(false);
    });
});

describe('circuit breaker', () => {
    it('stops requesting after a blocked endpoint answers', async () => {
        const c = await setup();
        type(c, 'shirt');
        await vi.advanceTimersByTimeAsync(250);
        calls[0].fail(403);
        await vi.runAllTimersAsync();
        expect(c.open).toBe(false);

        type(c, 'shirts');
        await vi.advanceTimersByTimeAsync(250);
        type(c, 'trousers');
        await vi.advanceTimersByTimeAsync(250);

        // One 403 is enough. Every later keystroke would otherwise be counted
        // against the shopper by whatever rule is doing the blocking.
        expect(calls).toHaveLength(1);
        expect(c.loading).toBe(false);
    });

    it('does not trip on an abort, which is ordinary control flow', async () => {
        const c = await setup();
        type(c, 'shirt');
        await vi.advanceTimersByTimeAsync(250);
        type(c, 'shirts');
        await vi.advanceTimersByTimeAsync(250);
        calls[0].reject(abortError());
        await vi.runAllTimersAsync();

        calls[1].resolve([product('red-shirt')]);
        await vi.runAllTimersAsync();
        expect(c.results.map((r) => r.name)).toEqual(['red-shirt']);

        type(c, 'red shirt');
        await vi.advanceTimersByTimeAsync(250);
        expect(calls).toHaveLength(3);
    });
});

describe('island-derived endpoint (T-13)', () => {
    it('uses the island endpoint and passes the query as q', async () => {
        const c = await setup({
            baseUrl: 'https://example.test/shop/',
            suggestUrl: 'https://example.test/shop/de/nft/search/suggest',
        });
        type(c, 'red shirt');
        await vi.advanceTimersByTimeAsync(250);

        expect(calls[0].url).toBe('https://example.test/shop/de/nft/search/suggest?q=red+shirt');
    });

    it('falls back to a root-relative endpoint when the island omits it', async () => {
        const c = await setup({ baseUrl: 'https://example.test/' });
        type(c, 'shirt');
        await vi.advanceTimersByTimeAsync(250);

        expect(new URL(calls[0].url).pathname).toBe('/nft/search/suggest');
    });

    it('renders the server-formatted price and url untouched', async () => {
        const c = await setup();
        type(c, 'shirt');
        await vi.advanceTimersByTimeAsync(250);
        calls[0].resolve([product('red-shirt', '€19,99')]);
        await vi.runAllTimersAsync();

        expect(c.results[0].url).toBe('https://example.test/red-shirt');
        expect(c.results[0].price).toBe('€19,99');
    });

    it('points "Show all results" at the form action with the typed term', async () => {
        const c = mount(await setup(), '');
        c.$root.action = 'https://example.test/catalogsearch/result/';
        type(c, 'red shirt');
        await vi.advanceTimersByTimeAsync(250);
        calls[0].resolve([product('red-shirt', '€19,99')]);
        await vi.runAllTimersAsync();

        expect(c.allUrl).toBe('https://example.test/catalogsearch/result/?q=red+shirt');
    });
});

describe('header disclosure', () => {
    it('adopts the server-rendered query instead of blanking it', async () => {
        const c = mount(await setup(), 'jacket');

        expect(c.query).toBe('jacket');
    });

    it('focuses the input when its disclosure opens', async () => {
        const c = mount(await setup(), '');
        const details = c.$root.closest('details') as HTMLDetailsElement;
        details.open = true;
        details.dispatchEvent(new Event('toggle'));

        expect(document.activeElement).toBe(c.$root.querySelector('input[name="q"]'));
    });

    it('places the caret at the end of a prefilled query when it opens', async () => {
        const c = mount(await setup(), 'jacket');
        const details = c.$root.closest('details') as HTMLDetailsElement;
        const input = c.$root.querySelector('input[name="q"]') as HTMLInputElement;
        input.setSelectionRange(0, 0);
        details.open = true;
        details.dispatchEvent(new Event('toggle'));

        expect(input.selectionStart).toBe(6);
        expect(input.selectionEnd).toBe(6);
    });

    it('listens for outside clicks only while the disclosure is open', async () => {
        const c = mount(await setup(), '');
        const details = c.$root.closest('details') as HTMLDetailsElement;
        const added = vi.spyOn(document, 'addEventListener');
        const removed = vi.spyOn(document, 'removeEventListener');
        details.open = true;
        details.dispatchEvent(new Event('toggle'));

        document.body.click();
        expect(details.open).toBe(false);

        details.dispatchEvent(new Event('toggle'));
        const clicks = (spy: typeof added) => spy.mock.calls.filter(([type]) => type === 'click');
        expect(clicks(added)).toHaveLength(1);
        expect(clicks(removed)).toHaveLength(1);
        expect(clicks(removed)[0][1]).toBe(clicks(added)[0][1]);
    });
});

/** Render the header markup around the component and run its init(), as Alpine would. */
function mount(component: Awaited<ReturnType<typeof setup>>, value: string) {
    const details = document.createElement('details');
    details.innerHTML = '<summary>Search</summary><form><input type="search" name="q"></form>';
    document.body.append(details);
    const form = details.querySelector('form')!;
    form.querySelector('input')!.value = value;
    const c = component as any;
    c.$el = form;
    c.$root = form;
    c.init();
    return c;
}
