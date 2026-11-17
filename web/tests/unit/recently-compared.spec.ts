/**
 * Recently-compared strip: records the compare page's island (all current
 * compare items at once), renders at most four cards excluding the ids the
 * page already lists, and keeps the section hidden when empty.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import initRecentlyCompared from '../../ts/components/recently-compared';

const KEY = 'nft_recently_compared';

function product(id: number) {
    return {
        id,
        url: `/product-${id}.html`,
        name: `Product ${id}`,
        price: `$${id}.00`,
        image: `/img-${id}.jpg`,
    };
}

function page({ record, exclude = '' }: { record?: unknown[] | string; exclude?: string }) {
    const island = record === undefined
        ? ''
        : `<div data-nft-rc-record='${typeof record === 'string' ? record : JSON.stringify(record)}' hidden></div>`;
    document.body.innerHTML = `
        ${island}
        <section data-nft-recently-compared data-nft-rc-exclude="${exclude}" hidden>
            <div data-nft-rc-grid></div>
        </section>`;
}

const stored = () => JSON.parse(localStorage.getItem(KEY) || '[]');
const section = () => document.querySelector<HTMLElement>('[data-nft-recently-compared]')!;
const cards = () => Array.from(document.querySelectorAll('[data-nft-rc-grid] a'));

beforeEach(() => {
    localStorage.clear();
    document.body.innerHTML = '';
});

describe('recording', () => {
    it('records every product on the compare page, deduplicated', () => {
        page({ record: [product(1), product(2)] });
        initRecentlyCompared();
        page({ record: [product(2), product(3)] });
        initRecentlyCompared();
        expect(stored().map((i: { id: number }) => i.id)).toEqual([2, 3, 1]);
    });

    it('skips a malformed record island without throwing', () => {
        page({ record: '{not json' });
        expect(() => initRecentlyCompared()).not.toThrow();
        expect(stored()).toEqual([]);
    });

    it('records nothing from an empty compare page', () => {
        page({ record: [] });
        initRecentlyCompared();
        expect(stored()).toEqual([]);
    });
});

describe('rendering', () => {
    it('renders earlier compared products and unhides the section', () => {
        page({ record: [product(1), product(2)] });
        initRecentlyCompared();
        page({ exclude: '' });
        initRecentlyCompared();
        expect(section().hidden).toBe(false);
        expect(cards().map((a) => a.getAttribute('href')))
            .toEqual(['/product-1.html', '/product-2.html']);
    });

    it('excludes the ids the page already lists', () => {
        page({ record: [product(1), product(2), product(3)] });
        initRecentlyCompared();
        page({ exclude: '1,3' });
        initRecentlyCompared();
        expect(cards().map((a) => a.getAttribute('href'))).toEqual(['/product-2.html']);
    });

    it('shows at most four products', () => {
        page({ record: [1, 2, 3, 4, 5, 6].map(product) });
        initRecentlyCompared();
        page({ exclude: '' });
        initRecentlyCompared();
        expect(cards()).toHaveLength(4);
    });

    it('stays hidden when everything is excluded', () => {
        page({ record: [product(1)] });
        initRecentlyCompared();
        page({ exclude: '1' });
        initRecentlyCompared();
        expect(section().hidden).toBe(true);
        expect(cards()).toHaveLength(0);
    });
});
