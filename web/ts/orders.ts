/**
 * NFT orders bundle — deferred, loaded on the order view / shipment pages.
 *
 * Registers the shipment tracking dialog against the Alpine that nft-core owns. The tracking
 * link's href is the real popup URL, so with JS off it opens that page in a new tab; with JS the
 * popup body is fetched into a native <dialog> opened by x-htmldialog. The cancel-order dialog
 * needs no fetch and uses nft-core's nftDialog.
 */

import { globals } from './util/globals';
import dialog, { type DialogComponent } from './components/dialog';

export interface TrackingComponent extends DialogComponent {
    load(event: MouseEvent): Promise<void>;
}

/**
 * Replace the dialog body with a plain status note (translated text).
 *
 * @param {HTMLElement} body
 * @param {string} text
 * @returns {void}
 */
const note = (body: HTMLElement, text: string): void => {
    const p = document.createElement('p');
    p.className = 'p-6 text-sm text-muted';
    p.textContent = text;
    body.replaceChildren(p);
};

/**
 * Tracking dialog: opens on the link click and fetches the link's popup URL into the body ref.
 *
 * @returns {AlpineComponent<TrackingComponent>}
 */
export function tracking(): AlpineComponent<TrackingComponent> {
    return {
        ...dialog(),
        async load(event) {
            const link = event.currentTarget;
            const { body } = this.$refs;
            if (!(link instanceof HTMLAnchorElement) || !body) {
                return;
            }
            event.preventDefault();
            note(body, globals().i18n.trackingLoading);
            this.show();
            try {
                const res = await fetch(link.href, {
                    headers: { 'X-Requested-With': 'XMLHttpRequest' },
                    credentials: 'same-origin',
                });
                body.innerHTML = await res.text();
            } catch {
                note(body, globals().i18n.trackingUnavailable);
            }
        },
    };
}

if (!window.__nftOrdersReady) {
    window.__nftOrdersReady = true;
    document.addEventListener('alpine:init', () => {
        window.Alpine.data('nftTracking', tracking);
    });
}
