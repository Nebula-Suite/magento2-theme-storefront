/**
 * NFT catalog toolbar (S-16).
 *
 * Sort and page size are <select> elements whose option values are full server
 * generated URLs (built by the Toolbar block's getPagerUrl). One delegated change
 * listener navigates to the chosen URL, in place when the filter partial reload is
 * on. It sits on the document because the reload swaps the toolbar's DOM. Pagination
 * itself is plain server side links, no JS needed.
 */
import { reload } from './filters';

/**
 * Navigates to the URL a toolbar select picked.
 *
 * @param event change event from any element
 */
const onChange = (event: Event): void => {
    const select = event.target;
    if (!(select instanceof HTMLSelectElement) || !select.closest('[data-nft-reload]')) {
        return;
    }
    // With Nebula Find the list reloads in place (filters.ts); otherwise a full navigation.
    if (select.value && !reload(select.value)) {
        window.location.assign(select.value);
    }
};

export default function initToolbar(): void {
    document.addEventListener('change', onChange);
}
