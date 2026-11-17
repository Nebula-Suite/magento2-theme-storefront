/**
 * NFT downloadable link picker (PDP link cards, summary, live total, select all).
 *
 * The links[] checkboxes are server rendered inside cards (links.phtml, shown
 * only when the links are purchased separately), so the native POST works
 * without this component. From the checked boxes and the price map the
 * DownloadableData view model emits it derives the running total, the summary
 * lines and whether the required link is still missing. Submitting without one
 * is refused and focus moves to the first link; select all follows the boxes.
 */
import { formatPrice, PriceFormat } from '../util/price';
import { readConfig } from '../util/config';
import type { CustomOptionsPriceDetail } from './custom-options';

interface DownloadableConfig {
    basePrice?: number;
    priceFormat?: PriceFormat;
    currencyFormat?: string;
    links?: Record<string, number>;
    i18n?: { chooseLink?: string };
}

export interface DownloadableLine {
    key: string;
    label: string;
    amount: string;
}

export interface DownloadableComponent {
    config: DownloadableConfig;
    total: number;
    separate: boolean;
    /** Read by product/view.phtml for every component; stays false, the summary says what is missing. */
    needsSelection: boolean;
    lines: DownloadableLine[];
    requiredLeft: number;
    /** Surcharge of the custom options filled in (nftCustomOptions). */
    optionsDelta: number;
    init(): void;
    recompute(): void;
    selectAll(checked?: boolean | Event): void;
    readonly formattedTotal: string;
    readonly requiredLeftLabel: string;
    validateSubmit(event?: Event): void;
    linkBoxes(): HTMLInputElement[];
    linksSet(): HTMLElement | null;
}

export default function downloadableLinks(): AlpineComponent<DownloadableComponent> {
    return {
        config: {},
        total: 0,
        separate: false,
        needsSelection: false,
        lines: [],
        requiredLeft: 0,
        optionsDelta: 0,

        init() {
            // CSP build: read the config from the first-child JSON island that
            // product/view.phtml emits (x-data is a bare name).
            this.config = readConfig<DownloadableConfig>(this.$el, {});
            this.total = this.config.basePrice || 0;
            this.separate = this.linkBoxes().length > 0;
            this.$root.addEventListener('change', () => this.recompute());
            // Custom options nested in this scope announce their surcharge.
            this.$root.addEventListener('nft-options-price', (e) => {
                this.optionsDelta = (e as CustomEvent<CustomOptionsPriceDetail>).detail?.delta || 0;
            });
            // A narrow screen starts with the summary sheet folded to its total bar.
            try {
                if (window.matchMedia('(max-width: 1023px)').matches) {
                    this.$root.querySelector('[data-bundle-sheet]')?.removeAttribute('open');
                }
            } catch {
                /* best-effort */
            }
            this.$nextTick(() => this.recompute());
        },

        recompute() {
            const links = this.config.links || {};
            const format = (amount: number): string =>
                formatPrice(amount, this.config.priceFormat, this.config.currencyFormat);
            let sum = this.config.basePrice || 0;
            const lines: DownloadableLine[] = [];
            const boxes = this.linkBoxes();
            boxes.forEach((cb) => {
                if (!cb.checked) {
                    return;
                }
                const price = links[cb.value] || 0;
                sum += price;
                lines.push({ key: cb.value, label: cb.getAttribute('data-link-title') || '', amount: format(price) });
            });
            this.total = sum;
            this.lines = lines;

            const set = this.linksSet();
            const enabled = boxes.filter((cb) => !cb.disabled);
            const ticked = enabled.filter((cb) => cb.checked).length;
            const all = set?.querySelector<HTMLInputElement>('[data-select-all]');
            if (all) {
                all.checked = enabled.length > 0 && ticked === enabled.length;
                all.indeterminate = ticked > 0 && ticked < enabled.length;
            }

            this.requiredLeft = set?.hasAttribute('data-required') && lines.length === 0 ? 1 : 0;
            // aria-disabled keeps the button focusable, so a press can still say why.
            if (set) {
                set.closest('form')
                    ?.querySelector('button[type="submit"]:not([formnovalidate])')
                    ?.setAttribute('aria-disabled', this.requiredLeft > 0 ? 'true' : 'false');
            }
        },

        selectAll(checked?: boolean | Event) {
            let isChecked = false;
            if (typeof checked === 'boolean') {
                isChecked = checked;
            } else if (checked && typeof checked === 'object' && 'target' in checked) {
                isChecked = Boolean(((checked as Event).target as HTMLInputElement)?.checked);
            } else if (this.$event && typeof this.$event === 'object' && 'target' in this.$event) {
                isChecked = Boolean(((this.$event as Event).target as HTMLInputElement)?.checked);
            }
            this.linkBoxes().forEach((cb) => {
                if (!cb.disabled) {
                    cb.checked = isChecked;
                }
            });
            this.recompute();
        },

        get formattedTotal() {
            // Only override the server price when links are separately purchased or
            // a custom option adds a surcharge; otherwise let the server price show.
            if (!this.separate && !this.optionsDelta) {
                return '';
            }
            return formatPrice(this.total + this.optionsDelta, this.config.priceFormat, this.config.currencyFormat);
        },

        get requiredLeftLabel() {
            return this.config.i18n?.chooseLink || 'Choose at least one link';
        },

        validateSubmit(event?: Event) {
            const ev = event ?? (this.$event as Event | undefined);
            // Saving to the wishlist submits this form too, and a product without a link may be saved.
            if ((ev as SubmitEvent | undefined)?.submitter?.hasAttribute('formnovalidate')) {
                return;
            }
            this.recompute();
            if (this.requiredLeft === 0) {
                return;
            }
            ev?.preventDefault();
            const first = this.linkBoxes().find((cb) => !cb.disabled);
            const set = this.linksSet();
            (first ?? set)?.focus();
            set?.scrollIntoView?.({ block: 'center', behavior: 'smooth' });
        },

        // The separately-purchased link checkboxes within this component's scope.
        linkBoxes(): HTMLInputElement[] {
            return Array.from(
                this.$root.querySelectorAll<HTMLInputElement>('input[name="links[]"]')
            );
        },

        linksSet(): HTMLElement | null {
            return this.$root.querySelector<HTMLElement>('[data-download-links]');
        },
    };
}
