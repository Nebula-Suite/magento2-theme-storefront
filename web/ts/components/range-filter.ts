/**
 * Range filter slider (Siteation/nebula-frontend#780).
 *
 * layer/range.phtml renders a plain GET form with a min and a max field that works without JS
 * (Nebula Find redirects it to the canonical link). This shows the two native range inputs the
 * template ships hidden, one per handle, and keeps them, the fields and the value readout in
 * step. Releasing a handle (or a pause in arrow key steps) or submitting the form applies the
 * canonical `<var>=from-to` link through the filter partial reload, or a normal navigation when
 * that is off. Native range inputs bring keyboard and screen reader support; each handle carries
 * its own label and a formatted aria-valuetext.
 *
 * Inside the drawer's filter form the range is a plain element, not a form of its own; its Apply
 * button then submits the drawer form. In Instant mode the submit is caught in the capture phase,
 * before filters.ts sees it, and a release or submit applies the range onto the drawer's URL. In
 * Apply button mode (owner decision D1) a release only stages the range like a tick: filters.ts
 * previews it, and its Apply, or the range's own, applies the ticks and the range together.
 *
 * Values in the form are display units; the link is in base units (a price divided by the
 * currency rate), as core's price filter reads it. A side at the end of the track is left open,
 * except a top that core cannot read open (decimal attributes), which keeps the max.
 */
import { applyMode, formUrl, reload, stage } from './filters';

const FORM = '[data-nft-range]';
const DRAWER_FORM = '[data-nft-filter-form]';
const APPLY_DELAY = 500;

type Side = 'min' | 'max';

let timer: ReturnType<typeof setTimeout> | undefined;
/** The control to focus again once the partial reload has swapped the drawer. */
let refocus: string | null = null;

const handle = (form: HTMLElement, side: Side): HTMLInputElement | null =>
    form.querySelector(`[data-nft-range-handle="${side}"]`);

const field = (form: HTMLElement, side: Side): HTMLInputElement | null =>
    form.querySelector(`[data-nft-range-field="${side}"]`);

const bounds = (form: HTMLElement): { min: number; max: number } => {
    const input = handle(form, 'min');
    return { min: Number(input?.min ?? 0), max: Number(input?.max ?? 0) };
};

const decimals = (form: HTMLElement): number => Number(form.dataset.decimals ?? 0);

export const formatValue = (form: HTMLElement, value: number): string => {
    const digits = decimals(form);
    const options: Intl.NumberFormatOptions = form.dataset.currency
        ? { style: 'currency', currency: form.dataset.currency, minimumFractionDigits: digits, maximumFractionDigits: digits }
        : { maximumFractionDigits: digits };
    try {
        return new Intl.NumberFormat(form.dataset.locale || undefined, options).format(value);
    } catch {
        return value.toFixed(digits);
    }
};

/** A field's number, or null when it is empty or not a number. */
const read = (input: HTMLInputElement | null): number | null => {
    const raw = input?.value.trim().replace(',', '.') ?? '';
    const value = raw === '' ? NaN : Number(raw);
    return Number.isFinite(value) && value >= 0 ? value : null;
};

/** Paint the fill between the handles and the readout from the handle values. */
const paint = (form: HTMLElement): void => {
    const low = handle(form, 'min');
    const high = handle(form, 'max');
    if (!low || !high) {
        return;
    }
    const { min, max } = bounds(form);
    const span = max - min || 1;
    const from = Number(low.value);
    const to = Number(high.value);
    form.style.setProperty('--nft-range-from', `${((from - min) / span) * 100}%`);
    form.style.setProperty('--nft-range-to', `${((to - min) / span) * 100}%`);
    low.setAttribute('aria-valuetext', formatValue(form, from));
    high.setAttribute('aria-valuetext', formatValue(form, to));
    const output = form.querySelector('[data-nft-range-output]');
    if (output) {
        output.textContent = `${formatValue(form, from)} – ${formatValue(form, to)}`;
    }
};

/** Shortest decimal form, as Find's PHP writes it: `10`, `10.5`, never `10.0`. */
const urlNumber = (value: number): string => String(Number(value.toFixed(4)));

/**
 * The `from-to` value for the range in the fields, in base units; empty when both sides are open.
 *
 * @param form the range element
 * @returns the request value, or an empty string to drop the filter
 */
export const rangeValue = (form: HTMLElement): string => {
    const { min, max } = bounds(form);
    const rate = Number(form.dataset.rate) || 1;
    let from = read(field(form, 'min'));
    let to = read(field(form, 'max'));
    if (from !== null && to !== null && from > to) {
        [from, to] = [to, from];
    }
    if (from !== null && from <= min) {
        from = null;
    }
    if (to === null || to >= max) {
        to = form.hasAttribute('data-open-top') || from === null ? null : max;
    }
    // A zero side is open in Find's scheme, as in core's.
    const fromValue = from === null ? '' : urlNumber(from / rate).replace(/^0$/, '');
    const toValue = to === null ? '' : urlNumber(to / rate).replace(/^0$/, '');
    return fromValue === '' && toValue === '' ? '' : `${fromValue}-${toValue}`;
};

const drawerOf = (form: HTMLElement): HTMLFormElement | null => form.closest<HTMLFormElement>(DRAWER_FORM);

/**
 * The canonical link for the range in the fields. In the drawer form it is built on the URL the
 * drawer's ticks give, so they are kept; a range form of its own starts from the link that drops
 * this filter. Both sides open removes the filter.
 *
 * @param form the range element
 * @returns the absolute URL to load
 */
export const rangeUrl = (form: HTMLElement): string => {
    const drawer = drawerOf(form);
    const url = new URL(drawer ? formUrl(drawer) : (form.dataset.url ?? window.location.href), window.location.href);
    const name = form.dataset.var ?? '';
    const value = rangeValue(form);
    url.searchParams.delete(name);
    if (value !== '') {
        url.searchParams.set(name, value);
    }
    return url.href;
};

/** The drawer form when its ticks wait for Apply, so the range waits with them. */
const pendingDrawer = (form: HTMLElement): HTMLFormElement | null => {
    const drawer = drawerOf(form);
    return drawer && applyMode() === 'button' ? drawer : null;
};

const apply = (form: HTMLElement, focus: string | null): void => {
    clearTimeout(timer);
    const url = rangeUrl(form);
    refocus = focus;
    if (!reload(url, form)) {
        refocus = null;
        window.location.assign(url);
    }
};

/** Show the handles of every range form not yet enhanced, and focus the pending control. */
export const enhance = (root: ParentNode = document): void => {
    root.querySelectorAll<HTMLElement>(FORM).forEach((form) => {
        const slider = form.querySelector<HTMLElement>('[data-nft-range-slider]');
        if (slider?.hidden) {
            slider.hidden = false;
            paint(form);
        }
    });
    if (refocus) {
        root.querySelector<HTMLElement>(refocus)?.focus({ preventScroll: true });
        refocus = null;
    }
};

const onInput = (event: Event): void => {
    const input = event.target as HTMLInputElement;
    const form = input.closest?.<HTMLElement>(FORM);
    if (!form) {
        return;
    }
    const low = handle(form, 'min');
    const high = handle(form, 'max');
    if (!low || !high) {
        return;
    }
    const side = (input.dataset.nftRangeHandle ?? input.dataset.nftRangeField) as Side | undefined;
    if (input.dataset.nftRangeHandle) {
        // The handles never cross: the one moving stops at the other.
        if (side === 'min' && Number(low.value) > Number(high.value)) {
            low.value = high.value;
        }
        if (side === 'max' && Number(high.value) < Number(low.value)) {
            high.value = low.value;
        }
        const { min, max } = bounds(form);
        const digits = decimals(form);
        const minField = field(form, 'min');
        const maxField = field(form, 'max');
        if (minField) {
            minField.value = Number(low.value) <= min ? '' : Number(low.value).toFixed(digits);
        }
        if (maxField) {
            maxField.value = Number(high.value) >= max ? '' : Number(high.value).toFixed(digits);
        }
    } else if (side) {
        const value = read(input);
        const { min, max } = bounds(form);
        const target = side === 'min' ? low : high;
        target.value = String(value === null ? (side === 'min' ? min : max) : value);
    }
    paint(form);
    form.dataset.nftRangeValue = rangeValue(form);
};

const onChange = (event: Event): void => {
    const input = event.target as HTMLInputElement;
    const form = input.closest?.<HTMLElement>(FORM);
    if (!form) {
        return;
    }
    const drawer = pendingDrawer(form);
    if (drawer) {
        clearTimeout(timer);
        stage(drawer);
        return;
    }
    const side = input.dataset?.nftRangeHandle;
    if (!side) {
        return;
    }
    // A pointer release fires once; arrow keys fire per step, so wait for a pause.
    clearTimeout(timer);
    timer = setTimeout(
        () => apply(form, `${FORM}[data-var="${form.dataset.var}"] [data-nft-range-handle="${side}"]`),
        APPLY_DELAY,
    );
};

const onSubmit = (event: SubmitEvent): void => {
    const form = (event.submitter ?? (event.target as Element | null))?.closest?.<HTMLElement>(FORM);
    // In Apply button mode the drawer form's own submit applies the range with the ticks.
    if (!form || pendingDrawer(form)) {
        return;
    }
    event.preventDefault();
    event.stopPropagation();
    apply(form, null);
};

export default function initRangeFilter(): void {
    const filters = document.querySelector('[data-nft-filters]');
    if (!filters) {
        return;
    }
    enhance();
    document.addEventListener('input', onInput);
    document.addEventListener('change', onChange);
    document.addEventListener('submit', onSubmit, true);
    // The partial reload swaps the drawer's children; enhance whatever it brings in.
    new MutationObserver(() => enhance(filters)).observe(filters, { childList: true });
}
