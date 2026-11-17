/**
 * Catalog toolbar (S-16): a change on a sort / page-size select navigates to its
 * server-built URL, and anything else is ignored.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import initToolbar from '../../ts/components/toolbar';

const assign = vi.fn();

beforeAll(() => {
    initToolbar();
});

beforeEach(() => {
    assign.mockClear();
    vi.stubGlobal('location', { assign, href: 'http://localhost/category.html', origin: 'http://localhost' });
    document.body.innerHTML = `
        <div data-nft-reload>
            <select id="sort"><option value="">-</option><option value="/category.html?product_list_order=price">Price</option></select>
        </div>
        <select id="outside"><option value="/elsewhere">x</option></select>`;
});

afterEach(() => {
    vi.unstubAllGlobals();
});

const pick = (id: string, value: string): void => {
    const select = document.getElementById(id) as HTMLSelectElement;
    select.value = value;
    select.dispatchEvent(new Event('change', { bubbles: true }));
};

describe('change listener', () => {
    it('navigates to the chosen URL', () => {
        pick('sort', '/category.html?product_list_order=price');
        expect(assign).toHaveBeenCalledWith('/category.html?product_list_order=price');
    });

    it('does not navigate on an empty value', () => {
        pick('sort', '');
        expect(assign).not.toHaveBeenCalled();
    });

    it('ignores a select outside the toolbar', () => {
        pick('outside', '/elsewhere');
        expect(assign).not.toHaveBeenCalled();
    });
});
