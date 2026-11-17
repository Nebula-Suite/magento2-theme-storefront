/**
 * Recently-viewed strip: records the PDP island into localStorage, renders at
 * most four previously-viewed cards excluding the product the page already
 * shows, and keeps the section hidden when there is nothing to show.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import initRecentlyViewed from '../../ts/components/recently-viewed';

const KEY = 'nft_recently_viewed';

function product(id: number) {
    return {
        id,
        url: `/product-${id}.html`,
        name: `Product ${id}`,
        price: `$${id}.00`,
        image: `/img-${id}.jpg`,
    };
}

function pdp(current: ReturnType<typeof product> | string, currentId: number) {
    const record = typeof current === 'string' ? current : JSON.stringify(current);
    document.body.innerHTML = `
        <div data-nft-rv-record='${record}' hidden></div>
        <section data-nft-recently-viewed data-nft-rv-current="${currentId}" hidden>
            <div data-nft-rv-grid></div>
        </section>`;
}

const stored = () => JSON.parse(localStorage.getItem(KEY) || '[]');
const section = () => document.querySelector<HTMLElement>('[data-nft-recently-viewed]')!;
const cards = () => Array.from(document.querySelectorAll('[data-nft-rv-grid] a'));

beforeEach(() => {
    localStorage.clear();
    document.body.innerHTML = '';
});

describe('recording', () => {
    it('records the current product, most recent first', () => {
        pdp(product(1), 1);
        initRecentlyViewed();
        pdp(product(2), 2);
        initRecentlyViewed();
        expect(stored().map((i: { id: number }) => i.id)).toEqual([2, 1]);
    });

    it('skips a malformed record island without throwing', () => {
        pdp('{not json', 1);
        expect(() => initRecentlyViewed()).not.toThrow();
        expect(stored()).toEqual([]);
    });

    it('skips a record without an id', () => {
        pdp('{"name":"No id"}', 1);
        initRecentlyViewed();
        expect(stored()).toEqual([]);
    });
});

describe('rendering', () => {
    it('renders earlier products and unhides the section', () => {
        pdp(product(1), 1);
        initRecentlyViewed();
        pdp(product(2), 2);
        initRecentlyViewed();

        expect(section().hidden).toBe(false);
        expect(cards()).toHaveLength(1);
        const link = cards()[0] as HTMLAnchorElement;
        expect(link.getAttribute('href')).toBe('/product-1.html');
        expect(link.textContent).toContain('Product 1');
        expect(link.querySelector('img')?.getAttribute('src')).toBe('/img-1.jpg');
    });

    it('excludes the product the page currently shows', () => {
        pdp(product(1), 1);
        initRecentlyViewed();
        pdp(product(1), 1);
        initRecentlyViewed();
        expect(section().hidden).toBe(true);
        expect(cards()).toHaveLength(0);
    });

    it('shows at most four products', () => {
        for (let id = 1; id <= 6; id++) {
            pdp(product(id), id);
            initRecentlyViewed();
        }
        pdp(product(7), 7);
        initRecentlyViewed();
        expect(cards()).toHaveLength(4);
        expect((cards()[0] as HTMLAnchorElement).getAttribute('href')).toBe('/product-6.html');
    });

    it('stays hidden on a cold cache', () => {
        pdp(product(1), 1);
        initRecentlyViewed();
        expect(section().hidden).toBe(true);
    });

    it('tolerates a page without the strip section', () => {
        document.body.innerHTML = `<div data-nft-rv-record='${JSON.stringify(product(1))}'></div>`;
        expect(() => initRecentlyViewed()).not.toThrow();
        expect(stored().map((i: { id: number }) => i.id)).toEqual([1]);
    });
});

describe('price in the current currency', () => {
    it('formats a recorded base amount with the currency the section declares', () => {
        const money = {
            rate: 2,
            priceFormat: { requiredPrecision: 2, decimalSymbol: '.', groupSymbol: ',' },
            pattern: '$%s',
            labels: { from: 'From', to: 'To', asLowAs: 'As low as:', startingAt: 'Starting at' },
        };
        localStorage.setItem(KEY, JSON.stringify([
            { id: 7, url: '/7', name: 'Kit', image: '/7.jpg', amount: { type: 'bundle', min: 61, max: 77 } },
        ]));
        document.body.innerHTML = `
            <section data-nft-recently-viewed data-nft-rv-current="1" data-nft-strip-money='${JSON.stringify(money)}' hidden>
                <div data-nft-rv-grid></div>
            </section>`;
        initRecentlyViewed();
        expect(cards()[0].querySelectorAll('p')[1].textContent).toBe('From $122.00 To $154.00');
    });
});
