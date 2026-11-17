/**
 * Listing to PDP view transition (#496 step 7b): only the followed card's image
 * carries the shared name, and the page's own PDP main image never does when
 * the page is left.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { findCardImage, onPageShow, onPageSwap, PRODUCT_IMAGE_TRANSITION } from '../../ts/components/product-transition';

function swap(url: string | null, transition = true): PageSwapEvent {
    return {
        viewTransition: transition ? {} : null,
        activation: url === null ? null : { entry: { url } },
    } as unknown as PageSwapEvent;
}

const names = (): string[] =>
    [...document.querySelectorAll<HTMLElement>('img')].map((img) => img.style.viewTransitionName);

describe('product transition', () => {
    beforeEach(() => {
        document.body.innerHTML = `
            <img class="gallery-media" src="/main.jpg">
            <a href="/joust-bag.html"><img id="bag" src="/bag.jpg"></a>
            <a href="/joust-bag.html">Joust Bag</a>
            <a href="/hero-hoodie.html?color=red"><img id="hoodie" src="/hoodie.jpg"></a>`;
        onPageShow({ persisted: true } as PageTransitionEvent);
    });

    it('finds the card image by path, ignoring the query string', () => {
        const target = new URL('/hero-hoodie.html', document.baseURI);
        expect(findCardImage(target)?.id).toBe('hoodie');
    });

    it('returns null when no card image links to the target', () => {
        expect(findCardImage(new URL('/cart.html', document.baseURI))).toBeNull();
    });

    it('names only the followed card and unnames the PDP main image', () => {
        onPageSwap(swap(new URL('/joust-bag.html', document.baseURI).href));
        expect(names()).toEqual(['none', PRODUCT_IMAGE_TRANSITION, '']);
    });

    it('clears the previous names on the next swap', () => {
        onPageSwap(swap(new URL('/joust-bag.html', document.baseURI).href));
        onPageSwap(swap(new URL('/hero-hoodie.html', document.baseURI).href));
        expect(names()).toEqual(['none', '', PRODUCT_IMAGE_TRANSITION]);
    });

    it('unnames the PDP main image for a non-product target, naming no card', () => {
        onPageSwap(swap(new URL('/checkout/cart/', document.baseURI).href));
        expect(names()).toEqual(['none', '', '']);
    });

    it('unnames the PDP main image without a view transition too', () => {
        onPageSwap(swap(new URL('/joust-bag.html', document.baseURI).href, false));
        expect(names()).toEqual(['none', '', '']);
    });

    it('restores the names on a bfcache restore, not on a fresh show', () => {
        onPageSwap(swap(new URL('/joust-bag.html', document.baseURI).href));
        onPageShow({ persisted: false } as PageTransitionEvent);
        expect(names()).toEqual(['none', PRODUCT_IMAGE_TRANSITION, '']);
        onPageShow({ persisted: true } as PageTransitionEvent);
        expect(names()).toEqual(['', '', '']);
    });
});
