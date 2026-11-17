/**
 * Compare and wishlist header counters: both read a private-content section
 * from the customerData store under a cached header, so every field is
 * coerced defensively against a cold or server-shaped section bag.
 */
import { describe, expect, it } from 'vitest';
import compare from '../../ts/components/compare';
import wishlist from '../../ts/components/wishlist';

/**
 * Attach the one magic these components use. The cast adds what Alpine would add at runtime
 * rather than erasing the component's own type, so a renamed getter below is still a compile
 * error — which `as any` was quietly giving up.
 */
function withSection<T extends object>(factory: () => T, section: Record<string, unknown>): T {
    const component = factory() as T & { $store: { customerData: { get(): Record<string, unknown> } } };
    component.$store = { customerData: { get: () => section } };
    return component;
}

describe('compare', () => {
    it('reads a numeric count', () => {
        expect(withSection(compare, { count: 2 }).count).toBe(2);
    });

    it('coerces a string count', () => {
        expect(withSection(compare, { count: '3' }).count).toBe(3);
    });

    it('is 0 on a cold or garbled section', () => {
        expect(withSection(compare, {}).count).toBe(0);
        expect(withSection(compare, { count: 'many' }).count).toBe(0);
    });

    it('passes the list URL through and defaults to empty', () => {
        expect(withSection(compare, { listUrl: '/catalog/product_compare' }).listUrl)
            .toBe('/catalog/product_compare');
        expect(withSection(compare, {}).listUrl).toBe('');
        expect(withSection(compare, { listUrl: 7 }).listUrl).toBe('');
    });
});

describe('wishlist', () => {
    it('counts the wishlist items', () => {
        expect(withSection(wishlist, { items: [{}, {}] }).count).toBe(2);
    });

    it('is 0 when items is missing or not an array', () => {
        expect(withSection(wishlist, {}).count).toBe(0);
        expect(withSection(wishlist, { items: 2 }).count).toBe(0);
    });
});
