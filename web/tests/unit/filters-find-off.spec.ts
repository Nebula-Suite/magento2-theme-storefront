/**
 * The phone drawer's focus trap without Find (Siteation/nebula-frontend#973): the drawer has no
 * data-nft-partial there, and Tab must still wrap inside it.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import initFilters from '../../ts/components/filters';

beforeEach(() => {
    document.body.innerHTML = `
        <nav id="nft-filters" data-nft-filters>
            <details><summary>Colour</summary><a id="red" href="/shop.html?color=red">Red</a></details>
            <button data-nft-filters-apply>Show 12 products</button>
        </nav>
        <div data-nft-products><a href="/red-shirt.html">Red shirt</a></div>`;
    const nav = document.querySelector<HTMLElement>('[data-nft-filters]')!;
    const matches = nav.matches.bind(nav);
    vi.spyOn(nav, 'matches').mockImplementation((selector: string) => selector === ':popover-open' || matches(selector));
    vi.spyOn(HTMLElement.prototype, 'getClientRects').mockReturnValue([{}] as unknown as DOMRectList);
    initFilters();
});

afterEach(() => {
    vi.restoreAllMocks();
});

const tab = (shiftKey = false): KeyboardEvent => {
    const event = new KeyboardEvent('keydown', { key: 'Tab', shiftKey, bubbles: true, cancelable: true });
    document.activeElement!.dispatchEvent(event);
    return event;
};

describe('focus in the open drawer with Find off', () => {
    it('wraps Tab from the last control to the first', () => {
        document.querySelector<HTMLElement>('[data-nft-filters-apply]')!.focus();
        expect(tab().defaultPrevented).toBe(true);
        expect(document.activeElement?.tagName).toBe('SUMMARY');
    });

    it('wraps Shift+Tab from the first control to the last', () => {
        document.querySelector<HTMLElement>('summary')!.focus();
        expect(tab(true).defaultPrevented).toBe(true);
        expect(document.activeElement?.matches('[data-nft-filters-apply]')).toBe(true);
    });

    it('keeps the partial reload off', () => {
        const replace = vi.spyOn(history, 'replaceState');
        initFilters();
        expect(replace).not.toHaveBeenCalled();
    });
});
