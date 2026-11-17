/**
 * NFT catalog bundle — deferred, loaded only on pages that render a product
 * grid (category, search), the PDP, or a catalog-product widget. Each owning
 * template emits the <script> for it, so it never ships to a page that has no
 * catalog component on it.
 *
 * Registers the listing/PDP components against the Alpine that nft-core owns;
 * it does not import Alpine, so Alpine ships once. The guard keeps a double
 * load harmless (e.g. a category page that also embeds a product widget).
 */
import initToolbar from './components/toolbar';
import gallery from './components/gallery';
import configurable from './components/configurable';
import bundleOptions from './components/bundle-options';
import downloadableLinks from './components/downloadable-links';
import customOptions from './components/custom-options';
import review from './components/review';
import sendFriend from './components/send-friend';
import msrpPopup from './components/msrp-popup';
import initOptionsDisclosure from './components/options-disclosure';
import initReviewDisclosure from './components/review-disclosure';
import initRecentlyViewed from './components/recently-viewed';
import initProductTransition from './components/product-transition';
import initFilters from './components/filters';
import initFilterSearch from './components/filter-search';
import initRangeFilter from './components/range-filter';

if (!window.__nftCatalogReady) {
    window.__nftCatalogReady = true;
    // Set before alpine:init, so a module's own listener can extend the gallery (Pro's showcase layout).
    window.nftGalleryFactory = gallery;
    document.addEventListener('alpine:init', () => {
        const { Alpine } = window;
        Alpine.data('nftGallery', gallery);
        Alpine.data('nftConfigurable', configurable);
        Alpine.data('nftBundleOptions', bundleOptions);
        Alpine.data('nftDownloadableLinks', downloadableLinks);
        Alpine.data('nftCustomOptions', customOptions);
        Alpine.data('nftReview', review);
        Alpine.data('nftSendFriend', sendFriend);
        Alpine.data('nftMsrpPopup', msrpPopup);
    });

    initProductTransition();

    // Vanilla, no reactive state: the recently-viewed strip, the options disclosure, the filter partial reload, the search box inside long filters and the range sliders. This deferred bundle runs after parse, but guard anyway.
    const initVanilla = (): void => {
        initRecentlyViewed();
        initOptionsDisclosure();
        initReviewDisclosure();
        initToolbar();
        initFilters();
        initFilterSearch();
        initRangeFilter();
    };
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', initVanilla);
    } else {
        initVanilla();
    }
}
