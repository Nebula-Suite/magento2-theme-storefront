/**
 * Search inside a long filter (Siteation/nebula-frontend#781).
 *
 * layer/filter.phtml renders `[data-nft-filter-search]` hidden, right before the option list,
 * when the list reaches the merchant's threshold. Without JS the box stays hidden and the list
 * is the plain links; this shows the box and narrows the options as the shopper types. A search
 * also covers the options folded behind "Show more": it opens the fold for the length of the
 * search and puts it back as it was when the box is cleared.
 *
 * The listeners are delegated on the document and `reveal()` runs again after every partial
 * reload swap (filters.ts), because the swap brings back a fresh, hidden box.
 */

const BOX = '[data-nft-filter-search]';
const OPTION = 'li:not(.nft-filter-more)';

/** Options are matched on their visible label, ignoring case and accents. */
const fold = (text: string): string =>
    text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();

const listOf = (box: Element): HTMLElement | null => {
    const next = box.nextElementSibling;
    return next instanceof HTMLElement && next.classList.contains('nft-filter-options') ? next : null;
};

/** Show every search box on the page; safe to call again. */
export function reveal(root: ParentNode = document): void {
    root.querySelectorAll<HTMLElement>(BOX).forEach((box) => {
        box.hidden = false;
    });
}

/** Narrow the list behind `box` to the options matching `term`. */
export function filterOptions(box: HTMLElement, term: string): void {
    const list = listOf(box);
    if (!list) {
        return;
    }
    const needle = fold(term);
    const details = list.querySelector<HTMLDetailsElement>('.nft-filter-more > details');
    const status = box.querySelector<HTMLElement>('[role="status"]');

    if (details && details.dataset.nftWas === undefined) {
        details.dataset.nftWas = details.open ? '1' : '0';
    }
    let shown = 0;
    list.querySelectorAll<HTMLElement>(OPTION).forEach((item) => {
        const label = item.querySelector('[data-nft-label]')?.textContent ?? '';
        const match = needle === '' || fold(label).includes(needle);
        item.hidden = !match;
        shown += match ? 1 : 0;
    });

    if (needle === '') {
        list.removeAttribute('data-searching');
        if (details?.dataset.nftWas !== undefined) {
            details.open = details.dataset.nftWas === '1';
            delete details.dataset.nftWas;
        }
        if (status) {
            status.textContent = '';
        }
        return;
    }
    list.setAttribute('data-searching', '');
    if (details) {
        details.open = true;
    }
    if (status) {
        status.textContent = shown === 0 ? (status.dataset.empty ?? '') : '';
    }
}

const onInput = (event: Event): void => {
    const input = event.target;
    if (!(input instanceof HTMLInputElement)) {
        return;
    }
    const box = input.closest<HTMLElement>(BOX);
    if (box) {
        filterOptions(box, input.value);
    }
};

/**
 * Escape clears the term first; a second Escape then leaves the box to the browser. Enter stays in
 * the box: it sits inside the filter form, where it would otherwise submit the shopper's ticks.
 */
const onKeydown = (event: KeyboardEvent): void => {
    const input = event.target;
    if (event.key === 'Enter' && input instanceof HTMLInputElement && input.closest(BOX)) {
        event.preventDefault();
        return;
    }
    if (event.key !== 'Escape' || !(input instanceof HTMLInputElement) || input.value === '') {
        return;
    }
    const box = input.closest<HTMLElement>(BOX);
    if (box) {
        input.value = '';
        filterOptions(box, '');
        event.stopPropagation();
    }
};

export default function initFilterSearch(): void {
    reveal();
    document.addEventListener('input', onInput);
    document.addEventListener('keydown', onKeydown);
}
