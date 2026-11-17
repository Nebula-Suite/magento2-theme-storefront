/**
 * NFT listing to PDP view transition (nebula-frontend#496 step 7b).
 *
 * Cross-document view transitions are opted into in authored-content.css, which
 * also names the PDP main image. A listing has many card images, and a name must
 * be unique on a page, so only the card the shopper followed is named, at
 * `pageswap`, and the PDP main image is unnamed there too, so it is only ever the
 * incoming side. Where the browser has no view transitions, `pageswap` never fires.
 */

export const PRODUCT_IMAGE_TRANSITION = 'nft-product-image';

/** @type {HTMLElement[]} elements whose name this page set, cleared on the next swap or a bfcache restore */
let touched: HTMLElement[] = [];

/**
 * Finds the image of the card linking to the page being navigated to.
 *
 * @param {URL} target the destination URL
 * @param {ParentNode} root where to search
 * @returns {HTMLImageElement | null} the card image, or null when no card links there
 */
export function findCardImage(target: URL, root: ParentNode = document): HTMLImageElement | null {
    for (const link of root.querySelectorAll<HTMLAnchorElement>('a[href]')) {
        const href = new URL(link.href, document.baseURI);
        if (href.origin !== target.origin || href.pathname !== target.pathname) {
            continue;
        }
        const image = link.querySelector('img');
        if (image) {
            return image;
        }
    }
    return null;
}

/**
 * Clears every name this page set. A page restored from bfcache keeps them.
 *
 * @returns {void}
 */
function clearNames(): void {
    touched.forEach((element) => {
        element.style.viewTransitionName = '';
    });
    touched = [];
}

/**
 * Unnames the page's own main image on every swap, so it is only ever the new
 * side of a morph: leaving a PDP for the cart would otherwise play an old-only
 * fade of the image over the next page. When the destination is a card on this
 * page, that card's image is named so the browser morphs it into the PDP main
 * image (a related-product card on a PDP included).
 *
 * @param {PageSwapEvent} event the outgoing page's swap event
 * @returns {void}
 */
export function onPageSwap(event: PageSwapEvent): void {
    clearNames();
    touched = [...document.querySelectorAll<HTMLElement>('.gallery-media')];
    touched.forEach((main) => {
        main.style.viewTransitionName = 'none';
    });
    const url = event.activation?.entry?.url;
    if (!event.viewTransition || !url) {
        return;
    }
    const image = findCardImage(new URL(url));
    if (!image) {
        return;
    }
    image.style.viewTransitionName = PRODUCT_IMAGE_TRANSITION;
    touched.push(image);
}

/**
 * Restores the stylesheet's names when the page comes back from bfcache, before
 * it is revealed, so a PDP reached by back or forward can still be morphed into.
 *
 * @param {PageTransitionEvent} event the incoming page's show event
 * @returns {void}
 */
export function onPageShow(event: PageTransitionEvent): void {
    if (event.persisted) {
        clearNames();
    }
}

/**
 * Listens for the outgoing page swap and the bfcache restore.
 *
 * @returns {void}
 */
export default function initProductTransition(): void {
    window.addEventListener('pageswap', onPageSwap);
    window.addEventListener('pageshow', onPageShow);
}
