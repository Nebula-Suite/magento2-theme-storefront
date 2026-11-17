/**
 * NFT JS globals (M2).
 *
 * Reads the server-rendered `#nft-globals` JSON island once (base URL, store code
 * + website id, locale, default country, cookie config). The NFT counterpart of
 * Hyvä's BASE_URL / CURRENT_STORE_CODE / COOKIE_CONFIG globals, but as an inert
 * JSON island (CSP-safe) rather than inline assignments. Consumers: the
 * customerData store (store-change reconciliation) and, later, cookie-consent and
 * locale-aware formatting.
 */
export interface NftI18n {
    addedToCart: string;
    addToCartFailed: string;
    cartUpdateFailed: string;
    trackingLoading: string;
    trackingUnavailable: string;
}

export interface NftCookieConfig {
    domain: string;
    path: string;
    lifetime: number;
    secure: boolean;
}

/**
 * Nebula Find's popover contract (Siteation/nebula-frontend#777). Nebula_Find adds the key only while
 * Find is enabled for the store; its absence means "keep the classic dropdown".
 */
export interface NftFindConfig {
    url: string;
    /** Terms, categories and popular terms answer from this length. */
    minChars: number;
    /** Products only from catalog min_query_length, usually later than minChars. */
    productMinChars: number;
    sections: {
        terms: boolean;
        categories: boolean;
        products: boolean;
        popular: boolean;
        /** Present only when a module registers the pages source (Pro's CMS pages). */
        pages?: boolean;
    };
    /** Product columns in the popover from sm up; phones always show one. */
    productColumns: number;
}

export interface NftGlobals {
    baseUrl: string;
    /** Search-suggestion endpoint (nft/search/suggest), built server-side. */
    suggestUrl: string;
    storeCode: string;
    storeId: number;
    websiteId: number;
    locale: string;
    defaultCountry: string;
    cookieRestrictionMode: boolean;
    /** The visitor's real server-side auth state (FPC-safe, varies by CONTEXT_AUTH). */
    isLoggedIn: boolean;
    /** Refresh private content when a page comes back from the back/forward cache. */
    bfcacheRestore: boolean;
    cookie: NftCookieConfig;
    /** sections.xml: action route => the private-content sections a POST to it invalidates. */
    sectionInvalidation: Record<string, string[]>;
    /** Server-translated UI strings (T-27); English only as a missing-island fallback. */
    i18n: NftI18n;
    /** Present only while Nebula Find is enabled for the store. */
    find?: NftFindConfig;
}

const FALLBACK: NftGlobals = {
    baseUrl: '/',
    suggestUrl: '/nft/search/suggest',
    storeCode: '',
    storeId: 0,
    websiteId: 0,
    locale: 'en-US',
    defaultCountry: 'US',
    cookieRestrictionMode: false,
    isLoggedIn: false,
    bfcacheRestore: false,
    cookie: { domain: '', path: '/', lifetime: 0, secure: false },
    sectionInvalidation: {},
    i18n: {
        addedToCart: 'You added the product to your shopping cart.',
        addToCartFailed: 'Could not add the product. Please try again.',
        cartUpdateFailed: 'Could not update the cart. Please try again.',
        trackingLoading: 'Loading tracking…',
        trackingUnavailable: 'Tracking is unavailable right now.',
    },
};

let cached: NftGlobals | null = null;

/** The parsed globals, read once and memoised. Falls back to safe defaults. */
export function globals(): NftGlobals {
    if (cached) {
        return cached;
    }
    let result: NftGlobals = FALLBACK;
    const el = document.getElementById('nft-globals');
    if (el) {
        try {
            const parsed = JSON.parse(el.textContent || '{}');
            result = {
                ...FALLBACK,
                ...parsed,
                cookie: { ...FALLBACK.cookie, ...(parsed.cookie || {}) },
                i18n: { ...FALLBACK.i18n, ...(parsed.i18n || {}) },
            };
        } catch {
            result = FALLBACK;
        }
    }
    cached = result;
    return result;
}
