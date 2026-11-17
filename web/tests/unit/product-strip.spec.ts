/**
 * readStrip/recordStrip keep the recently-viewed / recently-compared record
 * store in localStorage: dedupe by id, most-recent-first, capped, and tolerant
 * of a cold or corrupt cache. Runs under jsdom, which also proves the DOM
 * environment for the rest of the unit suite.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { readStrip, recordStrip, stripCard, StripItem } from '../../ts/util/product-strip';

const KEY = 'nft-test-strip';

function item(id: number, name = `Product ${id}`): StripItem {
    return { id, url: `/product-${id}.html`, name, price: '$1.00', image: `/img-${id}.jpg` };
}

beforeEach(() => {
    localStorage.clear();
});

describe('readStrip', () => {
    it('returns [] on a cold cache', () => {
        expect(readStrip(KEY)).toEqual([]);
    });

    it('returns [] on corrupt JSON', () => {
        localStorage.setItem(KEY, '{not json');
        expect(readStrip(KEY)).toEqual([]);
    });

    it('returns [] when the stored value is not an array', () => {
        localStorage.setItem(KEY, '{"id":1}');
        expect(readStrip(KEY)).toEqual([]);
    });
});

describe('recordStrip', () => {
    it('prepends additions ahead of existing records', () => {
        recordStrip(KEY, [item(1)], 5);
        recordStrip(KEY, [item(2)], 5);
        expect(readStrip(KEY).map((i) => i.id)).toEqual([2, 1]);
    });

    it('dedupes by id, keeping the newest record', () => {
        recordStrip(KEY, [item(1, 'Old name')], 5);
        recordStrip(KEY, [item(2), item(1, 'New name')], 5);
        const ids = readStrip(KEY).map((i) => i.id);
        expect(ids).toEqual([2, 1]);
        expect(readStrip(KEY)[1].name).toBe('New name');
    });

    it('caps the list', () => {
        recordStrip(KEY, [item(1), item(2), item(3)], 2);
        expect(readStrip(KEY).map((i) => i.id)).toEqual([1, 2]);
    });
});

describe('stripCard (T-12, issue #51)', () => {
    // esc() escaped & < > but not quotes, and the values were interpolated
    // straight into href/src/alt. A product named `24" Monitor" onerror=…`
    // broke out of the alt attribute; the DOM-built card cannot.
    const hostile: StripItem = {
        id: 9,
        url: '/24-monitor.html',
        name: '24" Monitor" onerror="alert(1)',
        price: '$199.00',
        image: '/monitor.jpg',
    };

    it('keeps a quoted product name inside the alt attribute', () => {
        const card = stripCard(hostile);
        const img = card.querySelector('img')!;
        expect(img.getAttribute('alt')).toBe('24" Monitor" onerror="alert(1)');
        expect(img.hasAttribute('onerror')).toBe(false);
        expect(img.getAttribute('src')).toBe('/monitor.jpg');
    });

    it('renders a well-formed card around the hostile name', () => {
        const card = stripCard(hostile);
        expect(card.querySelectorAll('img')).toHaveLength(1);
        expect(card.getAttribute('href')).toBe('/24-monitor.html');
        const [name, price] = Array.from(card.querySelectorAll('p'));
        expect(name.textContent).toBe('24" Monitor" onerror="alert(1)');
        expect(price.textContent).toBe('$199.00');
    });

    it('keeps a quoted URL inside href and src', () => {
        const card = stripCard({
            ...hostile,
            url: '/a"b.html',
            image: '/i"m.jpg',
        });
        expect(card.getAttribute('href')).toBe('/a"b.html');
        expect(card.querySelector('img')!.getAttribute('src')).toBe('/i"m.jpg');
    });
});
