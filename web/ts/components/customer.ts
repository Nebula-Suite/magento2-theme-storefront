/**
 * NFT customer (account menu) component.
 *
 * Shows the logged-in first name and the right account menu (account links when
 * logged in, sign in / register when not). Customer state comes from the shared
 * `customerData` Alpine store (see web/ts/store/customer-data.ts), which caches
 * Magento's private-content `customer` section and refreshes it on the
 * version-cookie bump that login (a POST) triggers. Logout (a GET) clears the
 * cache from the Sign Out link, so the next page reconciles back to guest.
 * Opening and closing the menu is the browser's (popover or dialog, see header-actions.phtml).
 */
export interface CustomerComponent {
    readonly firstname: string;
    readonly isLoggedIn: boolean;
}

export default function customer(): AlpineComponent<CustomerComponent> {
    return {
        get firstname() {
            const firstname = this.$store.customerData.get('customer').firstname;
            return typeof firstname === 'string' ? firstname : '';
        },

        get isLoggedIn() {
            return this.firstname !== '';
        },
    };
}
