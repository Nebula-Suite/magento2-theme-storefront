/**
 * NFT MSRP "Click for price" popup (verification-backlog, Msrp).
 *
 * One shared native <dialog> per page, opened by x-htmldialog. Each "Click for price" trigger
 * carries the product's name / real price / id / add-to-cart URL in data-* attributes; a click on
 * any of them fills the dialog and opens it. Add to Cart reuses the catalog AJAX path and
 * dispatches `nft-cart-updated` so the minicart refreshes. Replaces the legacy Magento_Msrp/js
 * widget and its text/x-magento-template.
 *
 * Markup contract: triggers [data-nft-msrp-open] with data-name/-price/-product-id/-add-url
 * anywhere on the page; the dialog binds `name`, `price` and `adding`.
 */
import { globals } from '../util/globals';
import dialog, { type DialogComponent } from './dialog';

export interface MsrpPopupComponent extends DialogComponent {
    name: string;
    price: string;
    addUrl: string;
    productId: string;
    adding: boolean;
    openFrom(event: MouseEvent): void;
    add(): Promise<void>;
}

const formKey = (): string => (document.cookie.match(/form_key=([^;]+)/) || [])[1] || '';

/**
 * Report a failed add to cart through the flash messages.
 *
 * @returns {void}
 */
const addFailed = (): void => {
    window.dispatchEvent(new CustomEvent('nft-message', {
        detail: { type: 'error', text: globals().i18n.addToCartFailed },
    }));
};

/**
 * Create the MSRP popup component; bind `openFrom` to window clicks.
 *
 * @returns {AlpineComponent<MsrpPopupComponent>}
 */
export default function msrpPopup(): AlpineComponent<MsrpPopupComponent> {
    return {
        ...dialog(),
        name: '',
        price: '',
        addUrl: '',
        productId: '',
        adding: false,

        openFrom(event) {
            const trigger = event.target instanceof Element
                ? event.target.closest<HTMLElement>('[data-nft-msrp-open]')
                : null;
            if (!trigger) {
                return;
            }
            this.name = trigger.dataset.name || '';
            this.price = trigger.dataset.price || '';
            this.addUrl = trigger.dataset.addUrl || '';
            this.productId = trigger.dataset.productId || '';
            this.show();
        },

        async add() {
            if (!this.addUrl || this.adding) {
                return;
            }
            this.adding = true;
            const data = new FormData();
            data.set('product', this.productId);
            data.set('form_key', formKey());
            try {
                const res = await fetch(this.addUrl, {
                    method: 'POST',
                    headers: { 'X-Requested-With': 'XMLHttpRequest' },
                    credentials: 'same-origin',
                    body: data,
                });
                // fetch() resolves on HTTP errors: without this check a 400/500 fell
                // through to nft-cart-updated and a success toast (T-10).
                if (!res.ok) {
                    addFailed();
                    return;
                }
                let json: { backUrl?: string } = {};
                try {
                    json = await res.json();
                } catch {
                    /* stay-on-page default returns {} */
                }
                if (json && json.backUrl) {
                    window.location.assign(json.backUrl);
                    return;
                }
                this.close();
                window.dispatchEvent(new CustomEvent('nft-cart-updated'));
            } catch {
                addFailed();
            } finally {
                this.adding = false;
            }
        },
    };
}
