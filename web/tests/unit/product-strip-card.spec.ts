/**
 * T-12 regression: user values (product name, URL, image) must never be able
 * to break out of the card's attributes. The old string-interpolation card
 * escaped & < > but not quotes, so a product named `24" Monitor` corrupted
 * the alt attribute and injected markup attributes.
 */
import { describe, expect, it } from 'vitest';
import { StripAmount, StripItem, StripMoney, stripCard } from '../../ts/util/product-strip';

function card(overrides: Partial<StripItem>): HTMLElement {
    const item: StripItem = {
        id: 1,
        url: '/p.html',
        name: 'Product',
        price: '$1.00',
        image: '/i.jpg',
        ...overrides,
    };
    const grid = document.createElement('div');
    grid.replaceChildren(stripCard(item));
    return grid;
}

describe('stripCard', () => {
    it('keeps a double-quoted name inside the alt attribute', () => {
        const grid = card({ name: '24" Monitor' });
        const img = grid.querySelector('img')!;
        expect(img.alt).toBe('24" Monitor');
        expect(grid.querySelector('p')!.textContent).toBe('24" Monitor');
    });

    it('does not let a quoted name inject attributes', () => {
        const grid = card({ name: '24" Monitor" onerror="hijacked' });
        const img = grid.querySelector('img')!;
        expect(img.alt).toBe('24" Monitor" onerror="hijacked');
        expect(img.getAttribute('onerror')).toBeNull();
        expect(grid.querySelectorAll('img')).toHaveLength(1);
    });

    it('keeps a single-quoted name intact', () => {
        const grid = card({ name: "Jack's Jacket" });
        expect(grid.querySelector('img')!.alt).toBe("Jack's Jacket");
    });

    it('keeps < and & literal in the visible name', () => {
        const grid = card({ name: 'Salt & Pepper <Set>' });
        expect(grid.querySelector('img')!.alt).toBe('Salt & Pepper <Set>');
        const nameEl = grid.querySelector('p')!;
        expect(nameEl.textContent).toBe('Salt & Pepper <Set>');
        expect(nameEl.children).toHaveLength(0);
    });

    it('does not let a quoted URL or image escape their attributes', () => {
        const grid = card({
            url: '/p.html" onclick="hijacked',
            image: '/i.jpg" onerror="hijacked',
        });
        const a = grid.querySelector('a')!;
        expect(a.getAttribute('href')).toBe('/p.html" onclick="hijacked');
        expect(a.getAttribute('onclick')).toBeNull();
        expect(grid.querySelector('img')!.getAttribute('onerror')).toBeNull();
    });

    it('renders the card structure: link > image frame + name + price', () => {
        const grid = card({ name: 'Plain', price: '$9.99' });
        const a = grid.querySelector('a.group.block')!;
        expect(a).not.toBeNull();
        expect(a.querySelector('div img[loading="lazy"]')).not.toBeNull();
        const ps = a.querySelectorAll('p');
        expect(ps).toHaveLength(2);
        expect(ps[1].textContent).toBe('$9.99');
    });
});

/**
 * The card's price is recorded in the base currency and shown in the currency of the page
 * rendering the strip, labelled per product type the way core's recently viewed widget labels it.
 */
describe('stripCard price', () => {
    const money: StripMoney = {
        rate: 1.415,
        priceFormat: { requiredPrecision: 2, decimalSymbol: '.', groupSymbol: ',' },
        pattern: '$%s',
        labels: { from: 'From', to: 'To', asLowAs: 'As low as:', startingAt: 'Starting at' },
    };
    const priceText = (amount: StripAmount, withMoney: StripMoney | undefined): string => {
        const grid = document.createElement('div');
        grid.replaceChildren(stripCard({ id: 1, url: '/p', name: 'P', image: '/i', amount }, withMoney));
        return grid.querySelectorAll('p')[1].textContent || '';
    };

    it('converts a base amount into the page currency', () => {
        expect(priceText({ type: 'simple', min: 10, max: 10 }, money)).toBe('$14.15');
    });

    it('shows a bundle with a price range as From and To', () => {
        expect(priceText({ type: 'bundle', min: 61, max: 77 }, money)).toBe('From $86.32 To $108.96');
    });

    it('shows a bundle without a range as one price', () => {
        expect(priceText({ type: 'bundle', min: 50, max: 50 }, money)).toBe('$70.75');
    });

    it('shows the lowest price of a configurable with a range as As low as', () => {
        expect(priceText({ type: 'configurable', min: 10, max: 12 }, money)).toBe('As low as: $14.15');
    });

    it('shows a grouped product as Starting at', () => {
        expect(priceText({ type: 'grouped', min: 10, max: 10 }, money)).toBe('Starting at $14.15');
    });

    it('falls back to the recorded text for a record from before amounts were kept', () => {
        const grid = document.createElement('div');
        grid.replaceChildren(stripCard({ id: 1, url: '/p', name: 'P', image: '/i', price: '€9.00' }, money));
        expect(grid.querySelectorAll('p')[1].textContent).toBe('€9.00');
    });

    it('shows no price rather than a wrong one when the page gives no currency', () => {
        expect(priceText({ type: 'simple', min: 10, max: 10 }, undefined)).toBe('');
    });
});
