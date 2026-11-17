/**
 * Filter partial reload (Siteation/nebula-frontend#779, owner decision D6).
 *
 * Every filter link, chip, Clear All, sort, direction, page size and pager link is a plain link
 * that works without JS. When Nebula Find is installed, layer/view.phtml marks the drawer with
 * `data-nft-partial` and this takes over those clicks: it fetches the SAME URL as a normal page
 * load (no extra header or query), so the full page cache keys it by URL and a reload, a shared
 * link and this request all hit one cache entry. From the response it swaps three regions:
 *
 *  - `[data-nft-filters-bar]`: the phone "Filter (N)" button
 *  - `[data-nft-filters]`: the drawer's children only, so an open popover drawer stays open and
 *    the "Show N products" apply button closes it onto the new list
 *  - `[data-nft-products]`: toolbar, grid and pager; Alpine's mutation observer starts the new
 *    cards' components
 *
 * then pushes the URL. Anything unexpected (an HTTP error, a response without the product list,
 * a network failure) falls back to a full navigation, so the worst case is the no-JS behaviour.
 *
 * Form controls and Apply mode (Siteation/nebula-frontend#892). With Find the drawer is one GET
 * form of check boxes (`[data-nft-filter-form]`). Each option group is a fieldset carrying its
 * request var; `formUrl()` writes the ticks into the current URL the way Find's FilterState does
 * (`color=49,52`, ascending, no page var), so every request is the URL a link would have had and
 * the page cache keeps working. The drawer's `data-apply-desktop` / `-mobile` say when a tick
 * applies:
 *
 *  - instant: the change reloads in place at once, as a link did.
 *  - button: the ticks, and a range slider moved or typed in, are pending. About 300 ms after the last one a background fetch of the URL
 *    they would give refreshes the option counts, the chips and the Apply button's
 *    "Show N products"; a newer tick cancels it. Apply swaps that response in, or fetches it if it
 *    has not arrived yet. A chip unticks its box rather than navigating.
 *
 * `pageshow` from the back-forward cache and popstate both bring the drawer back to the URL.
 */
import { reveal } from './filter-search';

const FILTERS = '[data-nft-filters]';
const BAR = '[data-nft-filters-bar]';
const PRODUCTS = '[data-nft-products]';
/** Links in the product region that reload it; product card links navigate as usual. */
const PRODUCT_LINKS = ':is([data-nft-reload], .nft-pager) a[href]';
const FORM = '[data-nft-filter-form]';
const GROUP = '[data-nft-filter-group]';
const APPLY = '[data-nft-filters-apply]';
const CHIPS = '[data-nft-chips]';
const COUNT = '[data-nft-count]';
const LIST_HEADING = '[data-nft-list-heading]';
/** A range slider in the drawer form; range-filter.ts keeps its `<var>=from-to` value on it. */
const RANGE = '[data-nft-range]';
const RANGE_FIELD = '[data-nft-range-field]';
const UNDO = '[data-nft-undo]';
/** Where the drawer becomes the filter column; layout.css and filters.css use the same width. */
const DESKTOP = '(min-width: 1024px)';
const PREVIEW_DELAY = 300;
const PAGE_VAR = 'p';

let controller: AbortController | null = null;
let status: HTMLElement | null = null;
let previewController: AbortController | null = null;
let previewTimer: ReturnType<typeof setTimeout> | undefined;
let preview: { url: string; doc: Document } | null = null;
/** Boxes ticked or unticked since the last apply, oldest first; "Undo last" takes the newest back. */
let picks: HTMLInputElement[] = [];

const enabled = (): boolean =>
    document.querySelector(`${FILTERS}[data-nft-partial]`) !== null && document.querySelector(PRODUCTS) !== null;

/** One polite live region, outside the swapped regions so an announcement is never cut off. */
const announce = (text: string): void => {
    if (!status) {
        status = document.createElement('p');
        status.className = 'sr-only';
        status.setAttribute('role', 'status');
    }
    if (!status.isConnected) {
        document.body.append(status);
    }
    status.textContent = text;
};

const summaryText = (details: Element): string =>
    details.querySelector('summary')?.textContent?.trim() ?? '';

/** Swap one region; the drawer keeps its own element so the popover state survives. */
const swap = (next: Document, selector: string): void => {
    const current = document.querySelector(selector);
    const incoming = next.querySelector(selector);
    if (!current || !incoming) {
        return;
    }
    if (selector === FILTERS) {
        current.replaceChildren(...Array.from(incoming.childNodes, (node) => document.importNode(node, true)));
    } else {
        current.replaceWith(document.importNode(incoming, true));
    }
};

/** Fetch a page as a document; throws on an HTTP error, as fetch() itself does not. */
const fetchPage = async (url: string, signal: AbortSignal): Promise<{ doc: Document; url: string }> => {
    const res = await fetch(url, { credentials: 'same-origin', signal });
    if (!res.ok) {
        throw new Error(String(res.status));
    }
    return { doc: new DOMParser().parseFromString(await res.text(), 'text/html'), url: res.url || url };
};

/**
 * Land on the new results (Siteation/nebula-frontend#895). The list heading takes focus when
 * `focus` is set; the page scrolls to the list when `always` (the phone drawer's Apply) or when
 * its top is out of view, and without
 * animation under prefers-reduced-motion.
 */
const landOnList = (focus: boolean, always = false): void => {
    const list = document.querySelector<HTMLElement>(PRODUCTS);
    if (!list) {
        return;
    }
    const target = list.querySelector<HTMLElement>(LIST_HEADING) ?? list;
    if (focus) {
        target.setAttribute('tabindex', '-1');
        target.focus({ preventScroll: true });
    }
    const top = list.getBoundingClientRect().top;
    if (always || top < 0 || top >= window.innerHeight) {
        const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
        list.scrollIntoView({ block: 'start', behavior: still ? 'auto' : 'smooth' });
    }
};

/**
 * Load `url` into the page; `origin` is the clicked link or ticked box, for focus and scroll.
 * `prefetched` is a response already in hand (an Apply button preview), swapped in without a fetch.
 */
export async function load(url: string, push = true, origin?: Element | null, prefetched?: Document): Promise<void> {
    controller?.abort();
    controller = new AbortController();
    clearPending();
    const products = document.querySelector(PRODUCTS);
    products?.setAttribute('aria-busy', 'true');

    let next: Document;
    let finalUrl = url;
    try {
        if (prefetched) {
            next = prefetched;
        } else {
            const page = await fetchPage(url, controller.signal);
            finalUrl = page.url;
            next = page.doc;
        }
        // fetch() resolves on HTTP errors: a 404/500 page has no product list to swap in.
        if (!next.querySelector(PRODUCTS)) {
            throw new Error('no product list');
        }
    } catch (error) {
        if ((error as Error).name !== 'AbortError') {
            window.location.assign(finalUrl);
        }
        return;
    }

    const filters = document.querySelector(FILTERS);
    const open = new Set(
        Array.from(filters?.querySelectorAll('details[open]') ?? [], summaryText),
    );
    const group = origin?.closest('details.nft-filter-section');
    const focusGroup = group ? summaryText(group) : null;
    const focusInFilters = filters?.contains(document.activeElement) ?? false;
    // A ticked box comes back under the same name and value.
    const box = origin instanceof HTMLInputElement && origin.name ? [origin.name, origin.value] : null;
    const fromList = origin != null && (products?.contains(origin) ?? false);

    swap(next, BAR);
    swap(next, FILTERS);
    swap(next, PRODUCTS);
    // The swapped drawer brings back hidden search boxes.
    reveal();
    if (next.title) {
        document.title = next.title;
    }
    if (push) {
        history.pushState({ nftFilters: true }, '', finalUrl);
    }

    // Groups the shopper opened stay open; the server already opens the active ones.
    document.querySelectorAll(`${FILTERS} details`).forEach((details) => {
        if (open.has(summaryText(details))) {
            (details as HTMLDetailsElement).open = true;
        }
    });
    // The clicked link is gone; keep keyboard focus in the drawer, on its group.
    if (focusInFilters) {
        const same = box
            ? Array.from(document.querySelectorAll<HTMLInputElement>(`${FILTERS} input`))
                .find((input) => input.name === box[0] && input.value === box[1])
            : undefined;
        const target = same ?? Array.from(document.querySelectorAll(`${FILTERS} summary`))
            .find((summary) => summary.parentElement && summaryText(summary.parentElement) === focusGroup);
        ((target ?? document.querySelector(`${FILTERS} h2`)) as HTMLElement | null)?.focus({ preventScroll: true });
    }
    const apply = document.querySelector(`${FILTERS} [data-nft-filters-apply]`);
    if (apply?.textContent) {
        announce(apply.textContent.trim());
    }
    // A pager or toolbar link sits in the list: focus its heading. A tick in the drawer keeps
    // focus there; either way the page scrolls only when the list top is out of view.
    if (origin) {
        landOnList(fromList);
    }
}

/**
 * Partial reload when this page has it on. False tells the caller to navigate itself; true means
 * the request is taken over (and still ends in a full navigation if it fails).
 */
export function reload(url: string, origin?: Element | null): boolean {
    if (!enabled()) {
        return false;
    }
    const target = new URL(url, window.location.href);
    if (target.origin !== window.location.origin) {
        return false;
    }
    void load(target.href, true, origin);
    return true;
}

/** Option ids as FilterState keeps them: digits only, no leading zeros, unique, shortest first. */
const sortIds = (ids: string[]): string[] =>
    Array.from(new Set(ids.filter((id) => /^\d{1,18}$/.test(id)).map((id) => id.replace(/^0+(?=\d)/, ''))))
        .sort((a, b) => a.length - b.length || (a < b ? -1 : a > b ? 1 : 0));

const canonical = (raw: string | null): string =>
    raw === null ? '' : sortIds(raw.split(',').map((id) => id.trim())).join(',');

const rangeChanged = (root: ParentNode): boolean =>
    Array.from(root.querySelectorAll<HTMLInputElement>(RANGE_FIELD)).some((input) => input.value !== input.defaultValue);

/**
 * The URL the form's ticks give, written like Find's FilterUrlBuilder: only groups whose canonical
 * value changes are rewritten, a group with nothing ticked is dropped, a new one is appended in
 * code order, and the page var goes.
 */
export function formUrl(form: HTMLFormElement, base: string = window.location.href): string {
    const url = new URL(base);
    const added: Array<[string, string]> = [];
    form.querySelectorAll<HTMLElement>(GROUP).forEach((group) => {
        const name = group.dataset.nftFilterGroup;
        if (!name) {
            return;
        }
        const ticked = Array.from(group.querySelectorAll<HTMLInputElement>('input:checked'), (input) => input.value);
        const value = sortIds(ticked).join(',');
        if (value === canonical(url.searchParams.get(name))) {
            return;
        }
        if (value === '') {
            url.searchParams.delete(name);
        } else if (url.searchParams.has(name)) {
            url.searchParams.set(name, value);
        } else {
            added.push([name, value]);
        }
    });
    // A range is rewritten only once the shopper changed it, like a link to it would be.
    form.querySelectorAll<HTMLElement>(RANGE).forEach((range) => {
        const { var: name, nftRangeValue: value } = range.dataset;
        if (!name || value === undefined || !rangeChanged(range)) {
            return;
        }
        url.searchParams.delete(name);
        if (value !== '') {
            added.push([name, value]);
        }
    });
    added.sort(([a], [b]) => (a < b ? -1 : 1)).forEach(([name, value]) => url.searchParams.append(name, value));
    url.searchParams.delete(PAGE_VAR);
    return url.href;
}

const formOf = (): HTMLFormElement | null => document.querySelector<HTMLFormElement>(`${FILTERS} ${FORM}`);

/**
 * `instant` or `button`, from the drawer's two settings. The desktop one only applies to the lg
 * sidebar column; an off-canvas panel covers the grid at every width, like the phone drawer.
 *
 * @returns {string} the apply mode in force
 */
export function applyMode(): string {
    const nav = document.querySelector<HTMLElement>(FILTERS);
    const wide = nav?.dataset.nftFiltersMode !== 'offcanvas' && (window.matchMedia?.(DESKTOP).matches ?? false);
    return (wide ? nav?.dataset.applyDesktop : nav?.dataset.applyMobile) === 'button' ? 'button' : 'instant';
}

/** filters.css shows the desktop Apply bar from this; without JS it is always shown. */
const markMode = (): void => {
    const nav = document.querySelector<HTMLElement>(FILTERS);
    if (nav?.dataset.applyDesktop) {
        nav.dataset.nftMode = applyMode();
    }
};

/** Whether any box or range differs from what the server rendered for the current URL. */
const isDirty = (form: HTMLFormElement): boolean =>
    Array.from(form.querySelectorAll<HTMLInputElement>('input[type=checkbox], input[type=radio]'))
        .some((input) => input.checked !== input.defaultChecked) || rangeChanged(form);

/**
 * Apply mode never offers an empty result (Siteation/nebula-frontend#893): with no products the
 * button stays disabled for assistive tech (aria-disabled keeps it focusable) and an "Undo last"
 * link takes the newest pick back.
 */
function setEmpty(empty: boolean): void {
    const button = document.querySelector<HTMLElement>(`${FILTERS} ${APPLY}`);
    if (!button) {
        return;
    }
    button.toggleAttribute('data-nft-empty', empty);
    if (empty) {
        button.setAttribute('aria-disabled', 'true');
    } else {
        button.removeAttribute('aria-disabled');
    }
    const existing = button.parentElement?.querySelector(UNDO) ?? null;
    if (!empty || !button.dataset.undo || picks.length === 0) {
        existing?.remove();
        return;
    }
    if (!existing) {
        const undo = document.createElement('button');
        undo.type = 'button';
        undo.className = 'nft-filters-undo';
        undo.setAttribute('data-nft-undo', '');
        undo.textContent = button.dataset.undo;
        button.after(undo);
    }
}

/** Take the newest pending pick back; the preview then restores the previous count. */
const undoLast = (): void => {
    const form = formOf();
    const box = picks.pop();
    if (!form || !box) {
        return;
    }
    box.checked = !box.checked;
    queuePreview(form);
    box.focus({ preventScroll: true });
};

function clearPending(): void {
    clearTimeout(previewTimer);
    previewController?.abort();
    previewController = null;
    preview = null;
    picks = [];
    document.querySelector(FILTERS)?.removeAttribute('data-nft-pending');
    setEmpty(false);
}

/**
 * Apply button mode: hold the per-filter cap (nebula_find/filters/max_selected, a group's
 * `data-max-selected`) on the pending ticks. At the cap the unticked boxes are disabled and point
 * at the group's hint; below it they come back. The server render does the same for applied ticks.
 */
const capGroup = (group: HTMLElement): void => {
    const max = Number(group.dataset.maxSelected ?? '0');
    const hint = group.querySelector<HTMLElement>('.nft-filter-cap');
    if (!max || !hint) {
        return;
    }
    const boxes = Array.from(group.querySelectorAll<HTMLInputElement>('input[type=checkbox]'));
    const atCap = boxes.filter((box) => box.checked).length >= max;
    hint.hidden = !atCap;
    boxes.forEach((box) => {
        const capped = atCap && !box.checked;
        box.disabled = capped;
        if (capped) {
            box.setAttribute('aria-describedby', hint.id);
        } else if (box.getAttribute('aria-describedby') === hint.id) {
            box.removeAttribute('aria-describedby');
        }
        // An option row reads its state from the box; a swatch is also muted while it has no products.
        box.closest('label.nft-swatch-option')?.toggleAttribute('data-muted', capped || box.getAttribute('aria-disabled') === 'true');
    });
};

const capGroups = (): void => document.querySelectorAll<HTMLElement>(`${FILTERS} ${GROUP}`).forEach(capGroup);

/** Counts, empty options, chips and the Apply label from a preview of the pending URL. */
const showPreview = (doc: Document): void => {
    const filters = document.querySelector(FILTERS);
    if (!filters) {
        return;
    }
    const groups = new Map(Array.from(doc.querySelectorAll<HTMLElement>(GROUP), (group) => [group.dataset.nftFilterGroup, group]));
    filters.querySelectorAll<HTMLInputElement>(`${GROUP} input[value]:not([type=hidden])`).forEach((input) => {
        const group = groups.get(input.closest<HTMLElement>(GROUP)?.dataset.nftFilterGroup);
        // A group the preview does not render at all is left as it is.
        if (!group || input.value === '') {
            return;
        }
        // Core leaves an option without products out of the response: that is a count of 0.
        const twin = Array.from(group.querySelectorAll<HTMLInputElement>('input'))
            .find((other) => other.name === input.name && other.value === input.value);
        const empty = !input.checked && (!twin || twin.getAttribute('aria-disabled') === 'true');
        if (empty) {
            input.setAttribute('aria-disabled', 'true');
        } else {
            input.removeAttribute('aria-disabled');
        }
        const label = input.closest('label');
        if (label?.classList.contains('nft-swatch-option')) {
            label.toggleAttribute('data-muted', empty);
        }
        // The visible number and the name that reads it ("Red, 3 products").
        const count = label?.querySelector<HTMLElement>(COUNT);
        if (count) {
            count.textContent = twin?.closest('label')?.querySelector(COUNT)?.textContent ?? '0';
        }
        const name = twin ? twin.getAttribute('aria-label') : input.dataset.zeroLabel;
        if (name && input.hasAttribute('aria-label')) {
            input.setAttribute('aria-label', name);
        }
    });

    capGroups();

    const chips = filters.querySelector(CHIPS);
    if (chips) {
        chips.replaceChildren(...Array.from(doc.querySelector(CHIPS)?.childNodes ?? [], (node) => document.importNode(node, true)));
    }

    const button = filters.querySelector<HTMLElement>(APPLY);
    const next = doc.querySelector<HTMLElement>(`${FILTERS} ${APPLY}`);
    if (button) {
        const total = next ? Number(next.dataset.count ?? '0') : 0;
        setEmpty(total === 0);
        const text = total > 0 && next?.textContent ? next.textContent.trim() : (button.dataset.empty ?? '');
        if (text) {
            button.textContent = text;
            announce(text);
        }
    }
};

const runPreview = async (form: HTMLFormElement, url: string): Promise<void> => {
    previewController?.abort();
    const own = new AbortController();
    previewController = own;
    try {
        const page = await fetchPage(url, own.signal);
        if (own.signal.aborted || formUrl(form) !== url) {
            return;
        }
        preview = { url, doc: page.doc };
        showPreview(page.doc);
    } catch {
        // A failed preview leaves the last counts; Apply still fetches the URL itself.
    }
};

/** A tick in button mode: hold it, then preview what it gives once the shopper pauses. */
const queuePreview = (form: HTMLFormElement): void => {
    clearTimeout(previewTimer);
    previewController?.abort();
    preview = null;
    document.querySelector(FILTERS)?.toggleAttribute('data-nft-pending', isDirty(form));
    const url = formUrl(form);
    previewTimer = setTimeout(() => void runPreview(form, url), PREVIEW_DELAY);
};

/**
 * Hold a change made outside the option groups (a range slider) as pending, as a tick is.
 *
 * @param form the drawer's filter form
 */
export function stage(form: HTMLFormElement): void {
    queuePreview(form);
}

/** "Selected (N)" on the group title: the server draws it from the URL, a tick moves it at once. */
const showSelected = (group: Element): void => {
    const note = group.closest('details')?.querySelector<HTMLElement>('summary [data-nft-selected]');
    if (!note) {
        return;
    }
    const n = group.querySelectorAll('input[value]:not([type=hidden]):not([value=""]):checked').length;
    note.textContent = n > 0 ? (note.dataset.label ?? '').replace('%1', String(n)) : '';
};

const onChange = (event: Event): void => {
    const input = event.target;
    const form = input instanceof HTMLInputElement ? input.closest<HTMLFormElement>(FORM) : null;
    if (!form || !input || !(input as HTMLInputElement).closest(GROUP) || !enabled()) {
        return;
    }
    showSelected((input as HTMLInputElement).closest(GROUP)!);
    if (applyMode() === 'instant') {
        reload(formUrl(form), input as Element);
    } else {
        picks.push(input as HTMLInputElement);
        const group = (input as HTMLInputElement).closest<HTMLElement>(GROUP);
        if (group) {
            capGroup(group);
        }
        queuePreview(form);
    }
};

/** The drawer's Apply button. Pending ticks are applied; with none it only closes the phone drawer. */
const onSubmit = (event: SubmitEvent): void => {
    const form = event.target;
    if (!(form instanceof HTMLFormElement) || !form.matches(FORM) || !enabled()) {
        return;
    }
    event.preventDefault();
    // Nothing matches: the button is disabled, so it neither applies nor closes the drawer.
    if (document.querySelector(`${FILTERS} ${APPLY}[aria-disabled="true"]`)) {
        return;
    }
    const nav = document.querySelector<HTMLElement>(FILTERS);
    const drawer = nav?.matches(':popover-open') ?? false;
    if (drawer) {
        nav?.hidePopover();
    }
    if (!isDirty(form)) {
        return;
    }
    const url = formUrl(form);
    const ready = preview?.url === url ? preview.doc : undefined;
    void load(url, true, drawer ? null : event.submitter, ready).then(() => {
        // From the phone drawer the shopper lands on the new list, heading focused.
        if (drawer) {
            landOnList(true, true);
        }
    });
};

/** A pending chip unticks its box; the preview then redraws the chips. */
const untick = (chip: HTMLElement): boolean => {
    const form = formOf();
    const { var: name, value } = chip.dataset;
    if (!form || !name || value === undefined || applyMode() !== 'button') {
        return false;
    }
    const group = Array.from(form.querySelectorAll<HTMLElement>(GROUP)).find((g) => g.dataset.nftFilterGroup === name);
    const box = Array.from(group?.querySelectorAll<HTMLInputElement>('input[value]:not([type=hidden])') ?? [])
        .find((input) => input.value === value);
    if (!group || !box) {
        return false;
    }
    if (box.type === 'radio') {
        const all = group.querySelector<HTMLInputElement>('input[type=radio][value=""]');
        if (all) {
            all.checked = true;
        } else {
            box.checked = false;
        }
    } else {
        box.checked = false;
        capGroup(group);
    }
    showSelected(group);
    queuePreview(form);
    return true;
};

/** In Apply button mode a group's Clear unticks its boxes and waits for Apply; elsewhere it is a link. */
const clearGroup = (clear: HTMLElement): boolean => {
    const form = formOf();
    const group = clear.closest<HTMLElement>(GROUP);
    if (!form || !group || applyMode() !== 'button') {
        return false;
    }
    group.querySelectorAll<HTMLInputElement>('input:not([type=hidden])').forEach((input) => {
        input.checked = input.type === 'radio' && input.value === '';
    });
    queuePreview(form);
    return true;
};

const onClick = (event: MouseEvent): void => {
    // An option without products stays focusable and announced, but cannot be ticked. The box has
    // already toggled when the click reaches here; preventing it puts the box back.
    const target = event.target as Element | null;
    if (target?.closest(UNDO)) {
        undoLast();
        return;
    }
    if (target instanceof HTMLInputElement && target.getAttribute('aria-disabled') === 'true' && target.closest(FORM)) {
        event.preventDefault();
        return;
    }
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
        return;
    }
    const link = (event.target as Element | null)?.closest?.('a[href]');
    if (!(link instanceof HTMLAnchorElement) || (link.target && link.target !== '_self') || link.hasAttribute('download')) {
        return;
    }
    if (link.matches('[data-nft-clear]') && clearGroup(link)) {
        event.preventDefault();
        return;
    }
    const chip = link.closest<HTMLElement>(`${CHIPS} a[data-var]`);
    if (chip && untick(chip)) {
        event.preventDefault();
        return;
    }
    const inFilters = link.closest(`${FILTERS}, ${BAR}`) !== null;
    const inList = link.closest(PRODUCTS) !== null && link.matches(PRODUCT_LINKS);
    if ((inFilters || inList) && reload(link.href, link)) {
        event.preventDefault();
    }
};

const TABBABLE = 'a[href], button, input, select, textarea, summary, [tabindex]';

/**
 * The phone drawer is a manual popover, which does not hold focus: Tab would run on into the page
 * behind it (Siteation/nebula-frontend#892). While it is open Tab wraps at either end.
 *
 * @param event the keydown
 */
const onKeyDown = (event: KeyboardEvent): void => {
    const nav = document.querySelector<HTMLElement>(FILTERS);
    if (event.key !== 'Tab' || event.defaultPrevented || !nav?.matches(':popover-open')) {
        return;
    }
    const stops = Array.from(nav.querySelectorAll<HTMLElement>(TABBABLE)).filter(
        (el) => el.tabIndex >= 0 && !(el as HTMLInputElement).disabled && el.getClientRects().length > 0,
    );
    const first = stops[0];
    const last = stops[stops.length - 1];
    if (!first || !last) {
        return;
    }
    const active = document.activeElement;
    if (!nav.contains(active)) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
    } else if (event.shiftKey && active === first) {
        event.preventDefault();
        last.focus();
    } else if (!event.shiftKey && active === last) {
        event.preventDefault();
        first.focus();
    }
};

const onPopState = (event: PopStateEvent): void => {
    if ((event.state as { nftFilters?: boolean } | null)?.nftFilters && enabled()) {
        void load(window.location.href, false);
    }
};

/**
 * A page restored from the back-forward cache can carry ticks that were never applied, and
 * counts or chips from their preview: reload the drawer for the URL.
 */
const onPageShow = (event: PageTransitionEvent): void => {
    const form = formOf();
    const pending = document.querySelector(`${FILTERS}[data-nft-pending]`) !== null;
    if (!event.persisted || !form || !enabled() || (!pending && !isDirty(form))) {
        return;
    }
    form.reset();
    void load(window.location.href, false);
};

export default function initFilters(): void {
    // The drawer exists without Find too, and its focus trap does not need the partial reload.
    if (document.querySelector(FILTERS) !== null) {
        document.addEventListener('keydown', onKeyDown);
    }
    if (!enabled()) {
        return;
    }
    // Mark the entry page too, so Back from the first filtered view reloads it partially.
    history.replaceState({ ...(history.state as object | null), nftFilters: true }, '');
    document.addEventListener('click', onClick);
    document.addEventListener('change', onChange);
    document.addEventListener('submit', onSubmit);
    window.addEventListener('popstate', onPopState);
    window.addEventListener('pageshow', onPageShow);
    markMode();
    window.matchMedia?.(DESKTOP).addEventListener?.('change', markMode);
}
