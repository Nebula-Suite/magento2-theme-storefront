/**
 * The seam between what the store writes and what the header reads.
 *
 * `web/types/nft.d.ts` types the private-content sections, and the header components read fields
 * off them. Those are two descriptions of one payload, held apart on purpose — the published
 * `CustomerDataStore` overloads `get()` per section name so a reader gets a shape rather than a bag
 * of `unknown`, and an object literal cannot satisfy an overloaded signature without a cast, which
 * is the thing this type work exists to remove.
 *
 * So this file is the thing that stops them drifting: the REAL store, holding a payload shaped like
 * Magento's, read through the REAL components. A field renamed on either side fails here. Type
 * checking alone cannot catch it, because the store writes whatever the server sent.
 */
import { describe, expect, it } from 'vitest';

import compare from '../../ts/components/compare';
import customerData from '../../ts/store/customer-data';
import minicart from '../../ts/components/minicart';
import wishlist from '../../ts/components/wishlist';

/** A payload shaped like Magento's `/customer/section/load` response. */
const SECTIONS = {
    cart: {
        summary_count: 2,
        subtotal: '€64.00',
        items: [
            {
                item_id: 41,
                product_name: 'Voyage Yoga Bag',
                qty: 1,
                product_url: 'https://shop.test/voyage-yoga-bag.html',
                product_price: '€32.00',
                product_image: { src: 'https://shop.test/media/voyage.jpg', alt: 'Voyage Yoga Bag' },
            },
        ],
    },
    customer: { firstname: 'Veronica', fullname: 'Veronica Costello' },
    wishlist: { counter: '3 items', items: [{}, {}, {}] },
    'compare-products': { count: 4, listUrl: 'https://shop.test/catalog/product_compare/' },
};

/** The store as the header sees it, holding a payload, with no network or storage involved. */
function storeHolding(sections: Record<string, Record<string, unknown>>) {
    const store = customerData();
    store.sections = sections;
    return store;
}

/** A component with the one magic Alpine would have given it. */
function reading<T extends object>(factory: () => T, store: ReturnType<typeof customerData>): T {
    const component = factory() as T & { $store: { customerData: unknown } };
    component.$store = { customerData: store };
    return component;
}

describe('the header reads the fields the store writes', () => {
    const store = storeHolding(SECTIONS);

    it('the minicart count, subtotal and items', () => {
        const cart = reading(minicart, store);

        expect(cart.count).toBe(2);
        expect(cart.subtotal).toBe('€64.00');
        expect(cart.items).toHaveLength(1);
        // The field the template binds. Before the bags were typed this was an `any` off an
        // `unknown[]`, so a rename on the server side reached the DOM as `undefined`.
        expect(cart.items[0].product_name).toBe('Voyage Yoga Bag');
        expect(cart.items[0].product_image.src).toContain('voyage.jpg');
    });

    it('the wishlist count', () => {
        expect(reading(wishlist, store).count).toBe(3);
    });

    it('the compare count and list URL', () => {
        const c = reading(compare, store);

        expect(c.count).toBe(4);
        expect(c.listUrl).toBe('https://shop.test/catalog/product_compare/');
    });
});

describe('and survives a payload that is not the happy one', () => {
    it('a cold store renders empty rather than throwing', () => {
        const store = storeHolding({});

        expect(reading(minicart, store).count).toBe(0);
        expect(reading(minicart, store).subtotal).toBe('');
        expect(reading(minicart, store).items).toEqual([]);
        expect(reading(wishlist, store).count).toBe(0);
        expect(reading(compare, store).count).toBe(0);
    });

    it('a section whose fields are the wrong type renders empty rather than garbage', () => {
        // Every field here type-checks as absent and arrives as something else, which is exactly
        // what a stale localStorage entry from an older theme version looks like.
        const store = storeHolding({
            cart: { summary_count: 'many', subtotal: 7, items: 'nope' },
            'compare-products': { count: 'lots', listUrl: 12 },
        });

        expect(reading(minicart, store).count).toBe(0);
        expect(reading(minicart, store).subtotal).toBe('');
        expect(reading(minicart, store).items).toEqual([]);
        expect(reading(compare, store).count).toBe(0);
        expect(reading(compare, store).listUrl).toBe('');
    });
});
