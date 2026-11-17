/**
 * NFT product custom options component (PDP live price + the checks native
 * validation cannot express).
 *
 * The option controls are server rendered (product/view/options.phtml) and post
 * Magento's own names; this component never owns their values. It watches them
 * and sums the surcharge of what is filled in, from the price map the
 * CustomOptions view model emits.
 *
 * Two placements. On a product with no type component it is the info column's
 * component and shows basePrice + surcharge as `formattedTotal`. Under a type
 * component (configurable, bundle, downloadable) it is nested on the options
 * block and announces the surcharge in an `nft-options-price` event, which that
 * component adds to its own total.
 *
 * Required fields use native `required`. A required checkbox group and the
 * upload size limit have no native attribute, so they are set as custom
 * validity on the first control and the browser reports them like the rest.
 */
import { formatPrice, PriceFormat } from '../util/price';
import { readConfig } from '../util/config';

interface CustomOptionsConfig {
    basePrice?: number;
    priceFormat?: PriceFormat;
    currencyFormat?: string;
    maxFileSize?: number;
    prices?: Record<string, number | Record<string, number>>;
    /** The same amounts priced on the regular price, for a struck-through price. */
    oldPrices?: Record<string, number | Record<string, number>>;
    i18n?: { chooseOne?: string; fileTooLarge?: string };
}

export interface CustomOptionsPriceDetail {
    delta: number;
    /** The surcharge on the regular price, which Luma adds to the struck-through price. */
    oldDelta: number;
}

export interface CustomOptionsComponent {
    config: CustomOptionsConfig;
    delta: number;
    needsSelection: boolean;
    init(): void;
    recompute(): void;
    checkValidity(): void;
    readonly formattedTotal: string;
    validateSubmit(event?: Event): void;
}

/** The option id a control posts, from options[<id>]... or options_<id>_file. */
function optionIdOf(name: string): string | null {
    return name.match(/^options\[(\d+)\]/)?.[1] ?? name.match(/^options_(\d+)_file$/)?.[1] ?? null;
}

export default function customOptions(): AlpineComponent<CustomOptionsComponent> {
    return {
        config: {},
        delta: 0,
        needsSelection: false,

        init() {
            // CSP build: x-data is a bare name; the config is the first-child JSON island.
            this.config = readConfig<CustomOptionsConfig>(this.$el, {});
            const onChange = (): void => {
                this.recompute();
                this.checkValidity();
            };
            this.$root.addEventListener('change', onChange);
            this.$root.addEventListener('input', onChange);
            this.$nextTick(onChange);
        },

        recompute() {
            const prices = this.config.prices || {};
            const oldPrices = this.config.oldPrices || prices;
            // A date is priced once, however many of its parts are filled.
            const priced = new Set<string>();
            let sum = 0;
            let oldSum = 0;

            const amountOf = (map: typeof prices, id: string, valueId?: string): number => {
                const price = map[id];
                if (typeof price === 'number') {
                    return price;
                }
                return (valueId && price?.[valueId]) || 0;
            };
            const add = (id: string, valueId?: string): void => {
                const price = prices[id];
                if (price === undefined) {
                    return;
                }
                if (typeof price === 'number') {
                    if (priced.has(id)) {
                        return;
                    }
                    priced.add(id);
                } else if (!valueId || price[valueId] === undefined) {
                    return;
                }
                sum += amountOf(prices, id, valueId);
                oldSum += amountOf(oldPrices, id, valueId);
            };

            this.$root
                .querySelectorAll<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>(
                    '[name^="options["], [name^="options_"][name$="_file"]'
                )
                .forEach((el) => {
                    const id = optionIdOf(el.name);
                    if (!id || el.disabled) {
                        return;
                    }
                    if (el instanceof HTMLSelectElement) {
                        const isDatePart = /\]\[\w+\]$/.test(el.name);
                        for (const option of el.selectedOptions) {
                            if (option.value !== '') {
                                add(id, isDatePart ? undefined : option.value);
                            }
                        }
                        return;
                    }
                    if (el instanceof HTMLInputElement && (el.type === 'checkbox' || el.type === 'radio')) {
                        if (el.checked && el.value !== '') {
                            add(id, el.value);
                        }
                        return;
                    }
                    if (el.value.trim() !== '') {
                        add(id);
                    }
                });

            // Editing a cart line: a kept upload has an empty file input, and is still charged.
            this.$root
                .querySelectorAll<HTMLInputElement>('input[type="radio"][value="save_old"]:checked')
                .forEach((el) => {
                    const id = el.name.match(/^options_(\d+)_file_action$/)?.[1];
                    if (id && !el.disabled) {
                        add(id);
                    }
                });

            this.delta = sum;
            this.$dispatch('nft-options-price', { delta: sum, oldDelta: oldSum } as CustomOptionsPriceDetail);
        },

        checkValidity() {
            const i18n = this.config.i18n || {};
            this.$root
                .querySelectorAll<HTMLElement>('[data-option-type="checkbox"][data-required]')
                .forEach((group) => {
                    const boxes = Array.from(group.querySelectorAll<HTMLInputElement>('input[type="checkbox"]'));
                    const none = !boxes.some((b) => b.checked);
                    boxes[0]?.setCustomValidity(none ? i18n.chooseOne || 'Please select at least one option.' : '');
                });

            const max = this.config.maxFileSize || 0;
            this.$root.querySelectorAll<HTMLInputElement>('input[type="file"]').forEach((input) => {
                const file = input.files?.[0];
                const tooLarge = !!file && max > 0 && file.size > max;
                input.setCustomValidity(tooLarge ? i18n.fileTooLarge || 'The file is too large.' : '');
            });
        },

        get formattedTotal() {
            if (!this.delta) {
                return '';
            }
            return formatPrice(
                (this.config.basePrice || 0) + this.delta,
                this.config.priceFormat,
                this.config.currencyFormat
            );
        },

        validateSubmit() {
            this.checkValidity();
            this.needsSelection = false;
        },
    };
}
