/**
 * NFT bundle configurator component (PDP picture cards, summary, live total).
 *
 * The option cards are server rendered (option/cards.phtml): each is a label
 * around a real input posting Magento's own bundle_option[...] names, so the
 * native POST works without this component. It reads the checked inputs and the
 * fieldsets' data attributes, and from them derives:
 *   - the running total: basePrice + each chosen selection's price * qty,
 *   - the summary lines, and how many required options are still unanswered,
 *   - the qty field of a single-choice option, re-seeded from the chosen
 *     selection on every change and hidden when that selection's qty is fixed.
 * Submitting with a required option unanswered is refused and focus moves to the
 * first such option; native `required` already covers the single-choice ones.
 *
 * Layout B adds a hero card ([data-bundle-hero]) and a slim bar that shows once
 * that card has scrolled up out of view (heroOut). The bar's qty field
 * ([data-qty-mirror]) posts nothing; it and the real `qty` field copy each other.
 *
 * Layout C renders the options as a step flow (nft-core ui/step-flow.phtml): every step
 * is in the page without JS. Here each tick of the jump list is restated from the
 * choices: done with what was chosen, current for the first unanswered required step.
 *
 * For a dynamic bundle basePrice is 0 and each selection carries its full price;
 * for a fixed bundle basePrice is the product price and selections carry deltas.
 * Custom options nested in this scope add their surcharge (nft-options-price).
 */
import { formatPrice, PriceFormat } from '../util/price';
import { readConfig } from '../util/config';
import type { CustomOptionsPriceDetail } from './custom-options';

interface BundleSelection {
    price: number;
    defaultQty: number;
    canChangeQty: boolean;
    name: string;
}

interface BundleConfig {
    isFixedPrice?: boolean;
    basePrice?: number;
    priceFormat?: PriceFormat;
    currencyFormat?: string;
    selections?: Record<string, BundleSelection>;
    i18n?: {
        oneLeft?: string;
        manyLeft?: string;
        included?: string;
        complete?: string;
        madeOf?: string;
        change?: string;
        add?: string;
        choose?: string;
    };
}

export interface BundleLine {
    key: string;
    label: string;
    amount: string;
}

export interface BundleComponent {
    config: BundleConfig;
    total: number;
    touched: boolean;
    /** Read by product/view.phtml for every component; stays false, the summary says what is missing. */
    needsSelection: boolean;
    lines: BundleLine[];
    requiredLeft: number;
    /** Required options on the page, answered or not. */
    requiredTotal: number;
    /** Names of the chosen selections, in page order. */
    names: string[];
    /** The layout B hero card has scrolled up out of view. */
    heroOut: boolean;
    /** Surcharge of the custom options filled in (nftCustomOptions). */
    optionsDelta: number;
    init(): void;
    recompute(): void;
    reseedQty(fieldset: HTMLElement): void;
    optionSets(): HTMLElement[];
    unanswered(): HTMLElement[];
    readonly formattedTotal: string;
    readonly requiredLeftLabel: string;
    /** The bundle has required options and every one is answered. */
    readonly isComplete: boolean;
    /** The one text the summary's live region speaks: choices left, complete, or nothing. */
    readonly statusLabel: string;
    readonly requiredMadeLabel: string;
    readonly chosenNames: string;
    watchHero(): void;
    syncQty(source: HTMLInputElement): void;
    steps(): HTMLElement[];
    firstOpenStep(): HTMLElement | undefined;
    chosenText(set: HTMLElement): string;
    syncTicks(): void;
    validateSubmit(event?: Event): void;
}

/**
 * Checked selection inputs of one option fieldset (a one-selection option's fixed card counts).
 *
 * @param {HTMLElement} fieldset
 * @returns {HTMLInputElement[]}
 */
function chosenIn(fieldset: HTMLElement): HTMLInputElement[] {
    return Array.from(fieldset.querySelectorAll<HTMLInputElement>('input[data-selection]')).filter(
        (input) => input.checked && (!input.disabled || input.hasAttribute('data-fixed-choice'))
    );
}

/**
 * The qty a chosen selection counts for: the option's own qty field when it is in use.
 *
 * @param {HTMLElement} fieldset
 * @param {BundleSelection | undefined} selection
 * @returns {number}
 */
function qtyOf(fieldset: HTMLElement, selection: BundleSelection | undefined): number {
    const field = fieldset.querySelector<HTMLInputElement>('[data-bundle-qty] input');
    if (field && !field.disabled) {
        const qty = parseFloat(field.value);
        if (Number.isFinite(qty) && qty > 0) {
            return qty;
        }
    }
    return selection?.defaultQty || 1;
}

/**
 * The add to cart buttons of a form, wherever they sit: layouts A and B render them outside
 * the form, joined by their `form` attribute, which `form.elements` follows.
 *
 * @param {HTMLFormElement | null} form
 * @returns {HTMLButtonElement[]}
 */
function addButtonsOf(form: HTMLFormElement | null): HTMLButtonElement[] {
    return Array.from(form?.elements ?? []).filter(
        (el): el is HTMLButtonElement =>
            el instanceof HTMLButtonElement && el.type === 'submit' && !el.hasAttribute('formnovalidate')
    );
}

export default function bundleOptions(): AlpineComponent<BundleComponent> {
    return {
        config: {},
        total: 0,
        touched: false,
        needsSelection: false,
        lines: [],
        requiredLeft: 0,
        requiredTotal: 0,
        names: [],
        heroOut: false,
        optionsDelta: 0,

        init() {
            // CSP build: x-data is a bare name, so the config (emitted by
            // product/view.phtml as a first-child JSON island) is read here.
            this.config = readConfig<BundleConfig>(this.$el, {});
            this.$root.addEventListener('change', (event) => {
                const target = event.target as HTMLInputElement | null;
                if (target) {
                    this.syncQty(target);
                }
                const fieldset = target?.closest<HTMLElement>('[data-bundle-option]');
                if (fieldset && target?.hasAttribute('data-selection')) {
                    this.reseedQty(fieldset);
                }
                this.recompute();
            });
            this.$root.addEventListener('input', (event) => {
                const target = event.target as HTMLInputElement | null;
                if (target) {
                    this.syncQty(target);
                }
                this.recompute();
            });
            this.watchHero();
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

        watchHero() {
            const hero = this.$root.querySelector<HTMLElement>('[data-bundle-hero]');
            if (!hero || typeof IntersectionObserver === 'undefined') {
                return;
            }
            // Out means scrolled past: a card still below the fold has not been reached yet.
            new IntersectionObserver((entries) => {
                const entry = entries[entries.length - 1];
                this.heroOut = !entry.isIntersecting && entry.boundingClientRect.top < 0;
            }).observe(hero);
        },

        syncQty(source) {
            const isMirror = source.hasAttribute('data-qty-mirror');
            if (!isMirror && source.name !== 'qty') {
                return;
            }
            const selector = isMirror ? 'input[name="qty"]' : 'input[data-qty-mirror]';
            this.$root.querySelectorAll<HTMLInputElement>(selector).forEach((other) => {
                other.value = source.value;
            });
        },

        steps() {
            return Array.from(this.$root.querySelectorAll<HTMLElement>('[data-step-flow] [data-step]'));
        },

        firstOpenStep() {
            return this.steps().find((step) => {
                const set = step.querySelector<HTMLElement>('[data-bundle-option]');
                return !!set && set.hasAttribute('data-required') && chosenIn(set).length === 0;
            });
        },

        chosenText(set) {
            return chosenIn(set)
                .map((input) => {
                    const name = this.config.selections?.[input.getAttribute('data-selection') || input.value]?.name || '';
                    const price = input.closest('label')?.querySelector('[data-price]')?.textContent?.trim() || '';
                    return price ? `${name} · ${price}` : name;
                })
                .join(', ');
        },

        syncTicks() {
            const current = this.firstOpenStep();
            this.steps().forEach((step) => {
                const tick = this.$root.querySelector<HTMLElement>(`[data-step-tick="${step.getAttribute('data-step')}"]`);
                const set = step.querySelector<HTMLElement>('[data-bundle-option]');
                if (!tick || !set) {
                    return;
                }
                const done = chosenIn(set).length > 0;
                const state = done ? 'done' : step === current ? 'current' : 'todo';
                tick.setAttribute('data-state', state);
                const link = tick.querySelector<HTMLElement>('a');
                if (state === 'current') {
                    link?.setAttribute('aria-current', 'step');
                } else {
                    link?.removeAttribute('aria-current');
                }
                const summary = tick.querySelector<HTMLElement>('.c-steps-summary');
                if (summary) {
                    summary.textContent = done ? this.chosenText(set) : '';
                }
            });
        },

        optionSets() {
            return Array.from(this.$root.querySelectorAll<HTMLElement>('[data-bundle-option]'));
        },

        unanswered() {
            return this.optionSets().filter((set) => set.hasAttribute('data-required') && chosenIn(set).length === 0);
        },

        reseedQty(fieldset) {
            const wrap = fieldset.querySelector<HTMLElement>('[data-bundle-qty]');
            const field = wrap?.querySelector<HTMLInputElement>('input');
            if (!wrap || !field) {
                return;
            }
            const chosen = chosenIn(fieldset)[0];
            const selection = chosen ? this.config.selections?.[chosen.value] : undefined;
            const changeable = !!selection?.canChangeQty;
            field.value = String(selection?.defaultQty || 1);
            field.disabled = !changeable;
            wrap.hidden = !changeable;
        },

        recompute() {
            const selections = this.config.selections || {};
            const format = (amount: number): string =>
                formatPrice(amount, this.config.priceFormat, this.config.currencyFormat);
            let sum = this.config.basePrice || 0;
            const included = this.config.i18n?.included || 'Included';
            const lines: BundleLine[] = [];
            const names: string[] = [];

            this.optionSets().forEach((set) => {
                chosenIn(set).forEach((input) => {
                    const id = input.getAttribute('data-selection') || input.value;
                    const selection = selections[id];
                    if (!selection) {
                        return;
                    }
                    const qty = qtyOf(set, selection);
                    const amount = selection.price * qty;
                    sum += amount;
                    names.push(selection.name);
                    lines.push({
                        key: `${set.getAttribute('data-bundle-option')}-${id}`,
                        label: `${qty} × ${selection.name}`,
                        amount: this.config.isFixedPrice && Math.abs(amount) < 0.00001 ? included : format(amount),
                    });
                });
            });

            this.lines = lines;
            this.names = names;
            this.requiredTotal = this.optionSets().filter((set) => set.hasAttribute('data-required')).length;
            this.touched = lines.length > 0;
            this.total = sum;
            this.requiredLeft = this.unanswered().length;
            this.syncTicks();
            // The add to cart button reads as unavailable until every required option is
            // answered; aria-disabled keeps it focusable, so a press can say why.
            addButtonsOf(this.$root.querySelector<HTMLFormElement>('form[action*="checkout/cart"]')).forEach((button) =>
                button.setAttribute('aria-disabled', this.requiredLeft > 0 ? 'true' : 'false')
            );
        },

        get formattedTotal() {
            if (!this.touched && !this.optionsDelta) {
                return '';
            }
            return formatPrice(this.total + this.optionsDelta, this.config.priceFormat, this.config.currencyFormat);
        },

        get requiredLeftLabel() {
            const i18n = this.config.i18n || {};
            if (this.requiredLeft === 1) {
                return i18n.oneLeft || '1 required choice left';
            }
            return (i18n.manyLeft || '%1 required choices left').replace('%1', String(this.requiredLeft));
        },

        get requiredMadeLabel() {
            if (this.requiredTotal === 0) {
                return '';
            }
            return (this.config.i18n?.madeOf || '%1 of %2 required choices made')
                .replace('%1', String(this.requiredTotal - this.requiredLeft))
                .replace('%2', String(this.requiredTotal));
        },

        get chosenNames() {
            return this.names.join(', ');
        },

        get isComplete() {
            return this.requiredTotal > 0 && this.requiredLeft === 0;
        },

        get statusLabel() {
            if (this.requiredLeft > 0) {
                return this.requiredLeftLabel;
            }
            return this.isComplete ? this.config.i18n?.complete || 'All required choices made' : '';
        },

        // Native `required` covers a single-choice option; a required multi-choice
        // option has no native rule, so the check and the focus move happen here.
        validateSubmit(event?: Event) {
            const ev = event ?? (this.$event as Event | undefined);
            // Saving to the wishlist submits this form too, and an unfinished choice may be saved.
            if ((ev as SubmitEvent | undefined)?.submitter?.hasAttribute('formnovalidate')) {
                return;
            }
            const missing = this.unanswered();
            if (missing.length === 0) {
                return;
            }
            ev?.preventDefault();
            const first = missing[0];
            const input = first.querySelector<HTMLInputElement>('input[data-selection]:not(:disabled)');
            (input ?? first).focus();
            first.scrollIntoView?.({ block: 'center', behavior: 'smooth' });
        },
    };
}
