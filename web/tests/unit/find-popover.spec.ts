/**
 * The Nebula Find popover: the island switch between
 * the classic dropdown and Find, the sectioned listbox model, popular terms on focus, and the
 * ARIA 1.2 combobox keyboard model (Down/Up, Home/End, Enter, Escape twice, Tab).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

interface FetchCall {
    url: string;
    resolve(body: unknown): void;
    fail(status: number): void;
}

let calls: FetchCall[];

const FIND = {
    url: 'https://example.test/find/suggest',
    minChars: 2,
    productMinChars: 3,
    sections: { terms: true, categories: true, products: true, popular: true },
    productColumns: 2,
};

const ANSWER = {
    terms: [{ text: 'shirt', url: '/catalogsearch/result/?q=shirt' }],
    categories: [{ name: 'Shirts', url: '/men/shirts.html', path: 'Men / Shirts' }],
    products: [
        { name: 'Red shirt', url: '/red-shirt.html', image: '/media/red.jpg', price: '$10.00' },
        { name: 'Blue shirt', url: '/blue-shirt.html', image: '/media/blue.jpg', price: '$12.00' },
    ],
};

/** Island, fetch stub, header markup and init(), as Alpine would run them. */
async function setup(island: Record<string, unknown> = { find: FIND }, inDetails = false) {
    document.body.innerHTML = '';
    const script = document.createElement('script');
    script.id = 'nft-globals';
    script.type = 'application/json';
    script.textContent = JSON.stringify(island);
    document.body.append(script);

    calls = [];
    vi.stubGlobal('fetch', vi.fn((url: string) => new Promise((resolve) => {
        calls.push({
            url,
            resolve: (body) => resolve({ ok: true, status: 200, json: () => Promise.resolve(body) } as Response),
            fail: (status) => resolve({
                ok: false,
                status,
                json: () => Promise.reject(new SyntaxError('Unexpected token <')),
            } as unknown as Response),
        });
    })));

    vi.resetModules();
    const search = (await import('../../ts/components/search')).default;
    const form = document.createElement('form');
    form.dataset.findCount = '%1 suggestions available.';
    form.dataset.findEmpty = 'No suggestions.';
    form.innerHTML = '<input type="search" name="q" aria-controls="search-results">';
    if (inDetails) {
        const details = document.createElement('details');
        details.innerHTML = '<summary>Search</summary>';
        details.append(form);
        details.open = true;
        document.body.append(details);
    } else {
        document.body.append(form);
    }
    const c = search() as any;
    c.$el = form;
    c.$root = form;
    c.init();
    return { c, input: form.querySelector('input') as HTMLInputElement };
}

function type(c: any, q: string) {
    c.query = q;
    c.onInput();
}

/** Dispatch a key on the input; returns whether the component prevented the default. */
function key(input: HTMLInputElement, name: string): boolean {
    const event = new KeyboardEvent('keydown', { key: name, cancelable: true });
    input.dispatchEvent(event);
    return event.defaultPrevented;
}

/** Type a query and land the standard answer. */
async function answered(inDetails = false) {
    const ctx = await setup({ find: FIND }, inDetails);
    type(ctx.c, 'shi');
    await vi.advanceTimersByTimeAsync(250);
    calls[0].resolve(ANSWER);
    await vi.runAllTimersAsync();
    return ctx;
}

beforeEach(() => {
    vi.useFakeTimers();
});

afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
});

describe('island switch', () => {
    it('stays the classic dropdown without a find key', async () => {
        const { c, input } = await setup({});
        expect(c.find).toBe(false);
        expect(c.legacy).toBe(true);

        type(c, 'sh'); // two characters: below the classic minimum of three
        await vi.advanceTimersByTimeAsync(250);
        expect(calls).toHaveLength(0);

        type(c, 'shirt');
        await vi.advanceTimersByTimeAsync(250);
        expect(new URL(calls[0].url).pathname).toBe('/nft/search/suggest');

        // No keyboard model is attached in classic mode.
        expect(key(input, 'ArrowDown')).toBe(false);
    });

    it('uses the Find endpoint from two characters when the key is present', async () => {
        const { c } = await setup();
        expect(c.find).toBe(true);
        type(c, 'sh');
        await vi.advanceTimersByTimeAsync(250);
        expect(calls[0].url).toBe('https://example.test/find/suggest?q=sh');
    });

    it('asks nothing below minChars', async () => {
        const { c } = await setup({ find: { ...FIND, minChars: 3 } });
        type(c, 'sh');
        await vi.advanceTimersByTimeAsync(250);
        expect(calls).toHaveLength(0);
        expect(c.open).toBe(false);
    });
});

describe('sectioned listbox', () => {
    it('flattens sections in order with ids under the listbox id', async () => {
        const { c } = await answered();
        expect(c.options.map((o: any) => [o.section, o.label, o.meta])).toEqual([
            ['terms', 'shirt', ''],
            ['categories', 'Shirts', 'Men / Shirts'],
            ['products', 'Red shirt', '$10.00'],
            ['products', 'Blue shirt', '$12.00'],
            ['all', 'Show all results', ''],
        ]);
        expect(c.options.map((o: any) => o.id)).toEqual([0, 1, 2, 3, 4].map((i) => `search-results-opt-${i}`));
        expect(c.section('products')).toHaveLength(2);
        expect(c.hasSection('popular')).toBe(false);
        expect(c.open).toBe(true);
    });

    it('places pages between categories and products when the island names the section', async () => {
        const { c } = await setup({ find: { ...FIND, sections: { ...FIND.sections, pages: true } } });
        type(c, 'shi');
        await vi.advanceTimersByTimeAsync(250);
        calls[0].resolve({ ...ANSWER, pages: [{ name: 'Shipping', url: '/shipping', meta: 'We ship within two days' }] });
        await vi.runAllTimersAsync();
        expect(c.options.map((o: any) => [o.section, o.label, o.meta])).toEqual([
            ['terms', 'shirt', ''],
            ['categories', 'Shirts', 'Men / Shirts'],
            ['pages', 'Shipping', 'We ship within two days'],
            ['products', 'Red shirt', '$10.00'],
            ['products', 'Blue shirt', '$12.00'],
            ['all', 'Show all results', ''],
        ]);
    });

    it('ignores pages while the island has no pages section (no source registered)', async () => {
        const { c } = await setup();
        type(c, 'shi');
        await vi.advanceTimersByTimeAsync(250);
        calls[0].resolve({ ...ANSWER, pages: [{ name: 'Shipping', url: '/shipping' }] });
        await vi.runAllTimersAsync();
        expect(c.hasSection('pages')).toBe(false);
        expect(c.options).toHaveLength(5);
    });

    it('drops a section the store switched off', async () => {
        const { c } = await setup({ find: { ...FIND, sections: { ...FIND.sections, categories: false } } });
        type(c, 'shi');
        await vi.advanceTimersByTimeAsync(250);
        calls[0].resolve(ANSWER);
        await vi.runAllTimersAsync();
        expect(c.hasSection('categories')).toBe(false);
        expect(c.options).toHaveLength(4);
    });

    it('shows terms and categories before products start', async () => {
        const { c } = await setup();
        type(c, 'sh');
        await vi.advanceTimersByTimeAsync(250);
        calls[0].resolve({ terms: ANSWER.terms, categories: ANSWER.categories, products: [] });
        await vi.runAllTimersAsync();
        expect(c.options.map((o: any) => o.section)).toEqual(['terms', 'categories', 'all']);
    });

    it('announces the count, and says so when nothing matches', async () => {
        const { c } = await answered();
        expect(c.announcement).toBe('4 suggestions available.');

        type(c, 'zzz');
        await vi.advanceTimersByTimeAsync(250);
        calls[1].resolve({ terms: [], categories: [], products: [] });
        await vi.runAllTimersAsync();
        expect(c.announcement).toBe('No suggestions.');
        expect(c.emptyMessage).toBe('No suggestions.');
    });

    it('keeps the popover open on a no-match query with a reachable "Search for" option', async () => {
        const { c } = await answered();
        c.$root.dataset.findSearch = 'Search for \u201c%1\u201d';
        c.$root.action = 'https://example.test/catalogsearch/result/';

        type(c, 'zzqxjv');
        await vi.advanceTimersByTimeAsync(250);
        calls[1].resolve({ terms: [], categories: [], products: [] });
        await vi.runAllTimersAsync();

        expect(c.open).toBe(true);
        expect(c.hasSection('fallback')).toBe(true);
        expect(c.options).toHaveLength(1);
        expect(c.options[0].label).toBe('Search for \u201czzqxjv\u201d');
        expect(c.options[0].url).toBe('https://example.test/catalogsearch/result/?q=zzqxjv');
        // Visible line and live region say the same thing.
        expect(c.emptyMessage).toBe(c.announcement);

        c.onKeydown(new KeyboardEvent('keydown', { key: 'ArrowDown' }));
        expect(c.activeId).toBe(c.options[0].id);
        const go = vi.spyOn(c, 'go').mockImplementation(() => {});
        c.onKeydown(new KeyboardEvent('keydown', { key: 'Enter' }));
        expect(go).toHaveBeenCalledWith('https://example.test/catalogsearch/result/?q=zzqxjv');
    });

    it('ends a typed lookup with "Show all results" to the results page, outside the count', async () => {
        const { c } = await answered();
        c.$root.action = 'https://example.test/catalogsearch/result/';
        c.setOptions(c.options.filter((o: any) => o.section !== 'all'), true);
        const all = c.section('all');
        expect(all).toHaveLength(1);
        expect(c.options[c.options.length - 1]).toBe(all[0]);
        expect(all[0].url).toBe('https://example.test/catalogsearch/result/?q=shi');
        expect(c.announcement).toBe('4 suggestions available.');

        c.onKeydown(new KeyboardEvent('keydown', { key: 'ArrowUp' }));
        expect(c.activeId).toBe(all[0].id);
        const go = vi.spyOn(c, 'go').mockImplementation(() => {});
        c.onKeydown(new KeyboardEvent('keydown', { key: 'Enter' }));
        expect(go).toHaveBeenCalledWith('https://example.test/catalogsearch/result/?q=shi');
    });

    it('leaves "Show all results" off popular terms and the no-match fallback', async () => {
        const { c } = await answered();
        c.query = '';
        c.setOptions([{ id: 'p', index: 0, section: 'popular', label: 'shirt', url: '/s', meta: '', image: '' }], false);
        expect(c.hasSection('all')).toBe(false);

        c.query = 'zzz';
        c.setOptions([], true);
        expect(c.hasSection('fallback')).toBe(true);
        expect(c.hasSection('all')).toBe(false);
    });

    it('drops the no-match line once a query has rows again', async () => {
        const { c } = await answered();
        type(c, 'zzz');
        await vi.advanceTimersByTimeAsync(250);
        calls[1].resolve({ terms: [], categories: [], products: [] });
        await vi.runAllTimersAsync();
        type(c, 'shirt');
        await vi.advanceTimersByTimeAsync(250);
        calls[2].resolve(ANSWER);
        await vi.runAllTimersAsync();
        expect(c.hasSection('fallback')).toBe(false);
        expect(c.emptyMessage).toBe('');
    });

    it('stands down after the endpoint answers 404 (Find switched off)', async () => {
        const { c } = await setup();
        type(c, 'shi');
        await vi.advanceTimersByTimeAsync(250);
        calls[0].fail(404);
        await vi.runAllTimersAsync();
        type(c, 'shir');
        await vi.advanceTimersByTimeAsync(250);
        expect(calls).toHaveLength(1);
        expect(c.open).toBe(false);
    });
});

describe('popular terms on focus', () => {
    it('fetches popular terms once with an empty q and reuses them', async () => {
        const { c } = await setup();
        c.onFocus();
        expect(calls[0].url).toBe('https://example.test/find/suggest?q=');
        calls[0].resolve({ popular: [{ text: 'jacket', url: '/q/jacket' }], terms: [], categories: [], products: [] });
        await vi.runAllTimersAsync();
        expect(c.options.map((o: any) => [o.section, o.label])).toEqual([['popular', 'jacket']]);
        expect(c.open).toBe(true);

        c.close();
        c.onFocus();
        expect(calls).toHaveLength(1);
        expect(c.open).toBe(true);
    });

    it('does not fetch when the popular section is off', async () => {
        const { c } = await setup({ find: { ...FIND, sections: { ...FIND.sections, popular: false } } });
        c.onFocus();
        expect(calls).toHaveLength(0);
        expect(c.open).toBe(false);
    });

    it('a late popular answer cannot replace what the shopper typed', async () => {
        const { c } = await setup();
        c.onFocus();
        type(c, 'shi');
        await vi.advanceTimersByTimeAsync(250);
        calls[1].resolve(ANSWER);
        await vi.runAllTimersAsync();
        calls[0].resolve({ popular: [{ text: 'jacket', url: '/q/jacket' }] });
        await vi.runAllTimersAsync();
        expect(c.options[0].label).toBe('shirt');
    });

    it('clearing the box brings popular terms back', async () => {
        const { c } = await answered();
        type(c, '');
        calls[1].resolve({ popular: [{ text: 'jacket', url: '/q/jacket' }] });
        await vi.runAllTimersAsync();
        expect(c.options.map((o: any) => o.label)).toEqual(['jacket']);
    });
});

describe('keyboard (ARIA 1.2 combobox)', () => {
    it('Down and Up move the active option and wrap', async () => {
        const { c, input } = await answered();
        expect(c.activeId).toBeNull();

        expect(key(input, 'ArrowDown')).toBe(true);
        expect(c.active).toBe(0);
        expect(c.activeId).toBe('search-results-opt-0');
        key(input, 'ArrowDown');
        key(input, 'ArrowDown');
        key(input, 'ArrowDown');
        key(input, 'ArrowDown');
        expect(c.active).toBe(4);
        key(input, 'ArrowDown');
        expect(c.active).toBe(0);
        key(input, 'ArrowUp');
        expect(c.active).toBe(4);
        expect(c.isActive(c.options[4])).toBe(true);
    });

    it('Down on a closed popover reopens it on the first option, Up on the last', async () => {
        const { c, input } = await answered();
        c.close();
        key(input, 'ArrowDown');
        expect(c.open).toBe(true);
        expect(c.active).toBe(0);
        c.close();
        key(input, 'ArrowUp');
        expect(c.active).toBe(4);
    });

    it('arrows do nothing with no options', async () => {
        const { c, input } = await setup();
        expect(key(input, 'ArrowDown')).toBe(false);
        expect(c.open).toBe(false);
    });

    it('Home and End jump only while an option is active', async () => {
        const { c, input } = await answered();
        expect(key(input, 'End')).toBe(false); // caret key in the text box
        key(input, 'ArrowDown');
        expect(key(input, 'End')).toBe(true);
        expect(c.active).toBe(4);
        expect(key(input, 'Home')).toBe(true);
        expect(c.active).toBe(0);
    });

    it('Enter follows the active option', async () => {
        const { c, input } = await answered();
        const go = vi.spyOn(c, 'go').mockImplementation(() => undefined);
        key(input, 'ArrowDown');
        key(input, 'ArrowDown');
        expect(key(input, 'Enter')).toBe(true);
        expect(go).toHaveBeenCalledWith('/men/shirts.html');
    });

    it('Enter with no active option submits the form as before', async () => {
        const { c, input } = await answered();
        const go = vi.spyOn(c, 'go').mockImplementation(() => undefined);
        expect(key(input, 'Enter')).toBe(false);
        expect(go).not.toHaveBeenCalled();
    });

    it('the first Escape closes, the second clears the box', async () => {
        const { c, input } = await answered();
        input.value = 'shi';
        key(input, 'ArrowDown');

        expect(key(input, 'Escape')).toBe(true);
        expect(c.open).toBe(false);
        expect(c.activeId).toBeNull();
        expect(c.query).toBe('shi');

        expect(key(input, 'Escape')).toBe(true);
        expect(c.query).toBe('');
        expect(input.value).toBe('');
        expect(c.options).toEqual([]);

        // Nothing left to close or clear: Escape is the browser's again.
        expect(key(input, 'Escape')).toBe(false);
    });

    it('Tab closes without trapping focus', async () => {
        const { c, input } = await answered();
        key(input, 'ArrowDown');
        expect(key(input, 'Tab')).toBe(false);
        expect(c.open).toBe(false);
        expect(c.activeId).toBeNull();
    });

    it('new results reset the active option', async () => {
        const { c, input } = await answered();
        key(input, 'ArrowDown');
        type(c, 'shir');
        await vi.advanceTimersByTimeAsync(250);
        calls[1].resolve(ANSWER);
        await vi.runAllTimersAsync();
        expect(c.active).toBe(-1);
        expect(c.activeId).toBeNull();
    });
});

describe('header disclosure', () => {
    it('sets the product column count from the island on the form', async () => {
        const { c } = await setup({ find: { ...FIND, productColumns: 1 } });
        expect(c.$root.style.getPropertyValue('--find-product-columns')).toBe('1');
    });

    it('falls back to two product columns when the island names none', async () => {
        const { c } = await setup({ find: { ...FIND, productColumns: undefined } });
        expect(c.$root.style.getPropertyValue('--find-product-columns')).toBe('2');
    });

    it('leaves the column count alone without Find', async () => {
        const { c } = await setup({});
        expect(c.$root.style.getPropertyValue('--find-product-columns')).toBe('');
    });

    it('Escape closes the results, then clears, then closes the disclosure onto its summary', async () => {
        const { c, input } = await answered(true);
        const details = input.closest('details') as HTMLDetailsElement;
        expect(key(input, 'Escape')).toBe(true);
        expect(c.open).toBe(false);
        expect(key(input, 'Escape')).toBe(true);
        expect(c.query).toBe('');
        expect(details.open).toBe(true);
        expect(key(input, 'Escape')).toBe(true);
        expect(details.open).toBe(false);
        expect(document.activeElement).toBe(details.querySelector('summary'));
    });

    it('Escape closes the disclosure in the classic dropdown too', async () => {
        const { input } = await setup({}, true);
        const details = input.closest('details') as HTMLDetailsElement;
        expect(key(input, 'Escape')).toBe(true);
        expect(details.open).toBe(false);
    });

    it('a click outside closes the disclosure, a click inside does not', async () => {
        const { input } = await setup({ find: FIND }, true);
        const details = input.closest('details') as HTMLDetailsElement;
        input.click();
        expect(details.open).toBe(true);
        document.body.click();
        expect(details.open).toBe(false);
    });

    it('clear empties the box and gives it focus back', async () => {
        const { c, input } = await answered();
        c.clear();
        expect(c.query).toBe('');
        expect(input.value).toBe('');
        expect(c.open).toBe(false);
        expect(document.activeElement).toBe(input);
    });
});
