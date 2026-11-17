/**
 * NFT wishlist header count (Tier 1 set #7).
 *
 * The wishlist is per-customer (uncacheable) but the header is cached, so the
 * count comes from the shared `customerData` Alpine store (see
 * web/ts/store/customer-data.ts), which caches Magento's private-content
 * `wishlist` section. Add/remove happen via native POST (a full navigation that
 * bumps the private-content version), so the store reconciles the count on the
 * next page load.
 *
 * A guest has no wishlist to open, so the icon opens the account panel (the login panel) instead
 * of navigating to the login page. Without JS the plain link still works. The logged-in flag is
 * the server-rendered one, so a customer section that has not loaded yet cannot misread a customer.
 */
import { globals } from '../util/globals';

export interface WishlistComponent {
    readonly count: number;
    openLogin(event: Event): void;
}

export default function wishlist(): AlpineComponent<WishlistComponent> {
    return {
        get count() {
            const items = this.$store.customerData.get('wishlist').items;
            return Array.isArray(items) ? items.length : 0;
        },

        openLogin(event) {
            const panel = document.getElementById('nft-account-panel');
            if (!panel || globals().isLoggedIn) {
                return;
            }
            event.preventDefault();
            if (panel instanceof HTMLDialogElement) {
                if (!panel.open) {
                    panel.showModal();
                }
            } else {
                panel.showPopover();
            }
        },
    };
}
