/**
 * Nebula Storefront mini cart component (S-24).
 *
 * The cart is private (uncacheable) but the header is cached, so the count
 * cannot be baked into the HTML. Cart data now comes from the shared
 * `customerData` Alpine store (see web/ts/store/customer-data.ts), which caches
 * Magento's private-content `cart` section in localStorage and refreshes it only
 * when stale or after a cart mutation — instead of this component fetching on
 * every page load. The count/subtotal/items getters read the store reactively,
 * so they update as soon as the store refreshes. The panel itself opens and closes natively (a
 * popover or a modal dialog, see header-actions.phtml); reveal() only opens it after an add to cart.
 */
import { globals } from '../util/globals';

/** One chosen option of a cart line, as text. */
export interface MinicartOptionLine {
    label: string;
    value: string;
}

/**
 * Plain text of a value that may hold markup (a file option's download link). DOMParser builds an
 * inert document, so nothing in the value loads or runs.
 *
 * @param {string} html
 * @returns {string}
 */
function textOf(html: string): string {
    if (!/[<&]/.test(html)) {
        return html.trim();
    }
    return (new DOMParser().parseFromString(html, 'text/html').body.textContent || '').trim();
}

/**
 * Text that is not markup but may hold entities (an escaped select title). A textarea's content is
 * never parsed as tags, so a typed value such as "<b>" survives; its document is inert too.
 *
 * @param {string} text
 * @returns {string}
 */
function decodedOf(text: string): string {
    if (!text.includes('&')) {
        return text.trim();
    }
    const area = new DOMParser().parseFromString('', 'text/html').createElement('textarea');
    area.innerHTML = text;
    return area.value.trim();
}

/**
 * Read the session form key from its cookie (see form-key.ts).
 *
 * @returns {string}
 */
function formKey(): string {
    return (document.cookie.match(/(?:^|; )form_key=([^;]+)/) || [])[1] || '';
}

/**
 * The cart and checkout pages render the cart server side, so after a minicart change they would
 * show stale lines and totals. Stock Magento's sidebar reloads them for the same reason.
 *
 * @returns {boolean}
 */
function onCartPage(): boolean {
    return document.body.classList.contains('checkout-cart-index')
        || document.body.classList.contains('checkout-index-index');
}

export interface MinicartComponent {
    busy: boolean;
    readonly count: number;
    readonly loaded: boolean;
    readonly failed: boolean;
    readonly subtotal: string;
    readonly items: StorefrontCartItem[];
    reveal(): void;
    retry(): void;
    productName(item: { product_name?: string }): string;
    optionLines(item: { options?: unknown }): MinicartOptionLine[];
    itemLabels(item: { labels?: unknown }): StorefrontCartItemLabel[];
    updateQty(event: SubmitEvent): Promise<void>;
    removeItem(event: MouseEvent): Promise<void>;
    send(action: string, data: FormData): Promise<void>;
}

export default function minicart(): AlpineComponent<MinicartComponent> {
    return {
        busy: false,

        get count() {
            return Number(this.$store.customerData.get('cart').summary_count) || 0;
        },

        // False while a POST-invalidated cart section is refetched: the panel then says loading
        // rather than claiming an empty cart.
        get loaded() {
            return Array.isArray(this.$store.customerData.get('cart').items);
        },

        // The refetch of an invalidated cart failed: nothing will fill the panel, so it says so
        // instead of loading forever.
        get failed() {
            return !this.loaded && this.$store.customerData.failed.includes('cart');
        },

        get subtotal() {
            const subtotal = this.$store.customerData.get('cart').subtotal;
            return typeof subtotal === 'string' ? subtotal : '';
        },

        get items() {
            // The check stays even though the type says StorefrontCartItem[] | undefined: the value came
            // off the network or out of localStorage, and the type describes what the storefront
            // means by a cart, not what arrived. What the type changed is that this now narrows to
            // StorefrontCartItem[] rather than any[], so the template's item.product_name is checked.
            const items = this.$store.customerData.get('cart').items;
            return Array.isArray(items) ? items : [];
        },

        /**
         * Open the panel (x-ref="panel") if it is closed: a dialog modally, anything else as a popover.
         *
         * @returns {void}
         */
        reveal() {
            const panel = this.$refs.panel;
            if (panel instanceof HTMLDialogElement) {
                if (!panel.open) {
                    panel.showModal();
                }
                return;
            }
            if (panel && !panel.matches(':popover-open')) {
                panel.showPopover();
            }
        },

        /**
         * Refetch the cart section after a failed load.
         *
         * @returns {void}
         */
        retry() {
            void this.$store.customerData.reload(['cart']);
        },

        /**
         * The line's product name as text. Core sends it HTML-escaped, so an entity in the stored
         * name (sample data's "&trade;") arrives as entity text; x-text prints only text, so the
         * decoded value cannot become markup.
         *
         * @param {{ product_name?: string }} item
         * @returns {string}
         */
        productName(item) {
            return decodedOf(String(item.product_name ?? ''));
        },

        // The chosen options of a line (variant, custom options, bundle choices, downloadable
        // links) as label/value text. Magento's print_value is the plain form of a value and never
        // markup (a typed text option's is the raw text), so only the formatted value is stripped.
        // Arrays (downloadable links) are joined.
        optionLines(item) {
            const options = Array.isArray(item.options) ? item.options : [];
            return options.map((option: Record<string, unknown>) => {
                const plain = 'print_value' in option;
                const raw = plain ? option.print_value : option.value;
                const text = (v: unknown) => (plain ? decodedOf(String(v ?? '')) : textOf(String(v ?? '')));
                const value = Array.isArray(raw) ? raw.map(text).join(', ') : text(raw);
                return { label: textOf(String(option.label ?? '')), value };
            });
        },

        /**
         * The labels a module added to the line, with every field forced to a string. The section
         * can come from localStorage written by an older build, so nothing about its shape is trusted.
         *
         * @param {{ labels?: unknown }} item
         * @returns {StorefrontCartItemLabel[]}
         */
        itemLabels(item) {
            const labels = Array.isArray(item.labels) ? item.labels : [];
            return labels
                .filter((label): label is Record<string, unknown> => typeof label === 'object' && label !== null)
                .map((label) => ({
                    text: String(label.text ?? ''),
                    class: String(label.class ?? ''),
                    image: String(label.image ?? ''),
                    width: Number(label.width) || undefined,
                    height: Number(label.height) || undefined,
                }))
                .filter((label) => label.text !== '' || label.image !== '');
        },

        /**
         * Post the line's form (item_id, item_qty) to Magento's sidebar quantity action.
         *
         * @param {SubmitEvent} event
         * @returns {Promise<void>}
         */
        async updateQty(event) {
            await this.send('updateItemQty', new FormData(event.target as HTMLFormElement));
        },

        /**
         * Remove the line named by the button's data-item-id.
         *
         * @param {MouseEvent} event
         * @returns {Promise<void>}
         */
        async removeItem(event) {
            const data = new FormData();
            data.set('item_id', (event.currentTarget as HTMLElement).dataset.itemId || '');
            await this.send('removeItem', data);
        },

        /**
         * Post to checkout/sidebar/<action>, then refresh the cart section, or toast the error.
         *
         * @param {string} action
         * @param {FormData} data
         * @returns {Promise<void>}
         */
        async send(action, data) {
            if (this.busy) {
                return;
            }
            this.busy = true;
            data.set('form_key', formKey());
            let error = globals().i18n.cartUpdateFailed;
            try {
                const res = await fetch(globals().baseUrl + 'checkout/sidebar/' + action, {
                    method: 'POST',
                    headers: { 'X-Requested-With': 'XMLHttpRequest' },
                    credentials: 'same-origin',
                    body: data,
                });
                const json: { success?: boolean; error_message?: string } = res.ok ? await res.json() : {};
                if (json.success) {
                    if (onCartPage()) {
                        window.location.reload();
                        return;
                    }
                    await this.$store.customerData.reload(['cart']);
                    return;
                }
                error = json.error_message || error;
            } catch {
                // Network or parse failure: the generic message below.
            } finally {
                this.busy = false;
            }
            window.dispatchEvent(new CustomEvent('nft-message', { detail: { type: 'error', text: error } }));
        },
    };
}
