/**
 * The NFT storefront's public type surface, for a module that extends it.
 *
 * **Copy or reference this one file.** It has no imports and no dependencies — not even
 * `alpinejs` — because a module author cannot `npm install` this theme: it is a Composer
 * package, and the types have to survive being copied into somebody else's toolchain. Add it
 * to your `tsconfig.json` `include`, or drop it beside your source, and `window.Alpine`,
 * `AlpineComponent<T>` and the store are typed.
 *
 * The theme's own `ts/globals.d.ts` references this file rather than redeclaring any of it, so
 * there is exactly one definition and an extension is typed against what the storefront
 * actually ships.
 */

declare global {
    /**
     * The Alpine instance the storefront creates, as much of it as an extension needs.
     *
     * Structural on purpose. Naming Alpine's own published types here would make this file
     * depend on the `alpinejs` package, and the first thing a module author would hit is a
     * version mismatch between their Alpine and ours over a global they do not own.
     */
    interface NftAlpine {
        readonly version: string;
        /** Register a component factory, by the name markup gives `x-data`. */
        data(name: string, callback: (...args: never[]) => object): void;
        /** Read a store; `customerData` is the one the storefront ships. */
        store(name: string): unknown;
    }

    interface Window {
        /**
         * The single Alpine instance, created and started by the nft-core bundle.
         *
         * **Read it inside an `alpine:init` listener, never at the top level of your bundle.**
         * Module bundles and the theme's are all deferred ES modules, so they run in document
         * order, and which side of the core bundle you land on is not yours to decide. Inside
         * the listener it is always there: the event is what `Alpine.start()` dispatches.
         */
        Alpine: NftAlpine;
    }

    /**
     * Detail of `nft-configurable-selection-changed`, which a configurable product's options
     * dispatch on every change to the selection, a cleared choice included. It bubbles from the
     * options element, so a listener on `window` hears every product on the page.
     */
    interface NftConfigurableSelectionChangedDetail {
        /** The configurable (parent) product; null when the page did not supply it. */
        productId: string | null;
        /** The attribute the shopper changed; null when the selection came from the URL. */
        attributeId: string | null;
        /** Attribute id to option id for every attribute; an empty string is not chosen yet. */
        selected: Record<string, string>;
        /** The child product the selection resolves to; null until every attribute is chosen. */
        childProductId: string | null;
    }

    /**
     * Detail of `nft-bfcache-restore`, dispatched on `window` when a page comes back from the
     * back/forward cache. Listen to it to refresh private data the header sections do not cover.
     * The versions differ when the visitor posted something (a cart change, a login) since.
     */
    interface NftBfcacheRestoreDetail {
        /** The private content version this page last saw. */
        previousVersion: string;
        /** The private content version now. */
        version: string;
    }

    interface WindowEventMap {
        'nft-configurable-selection-changed': CustomEvent<NftConfigurableSelectionChangedDetail>;
        'nft-bfcache-restore': CustomEvent<NftBfcacheRestoreDetail>;
    }

    /** One line item in the cart section. */
    interface NftCartItem {
        item_id: number;
        product_name: string;
        qty: number;
        product_url: string;
        product_price: string;
        /** Only what the header actually renders; Magento sends more. */
        product_image: { src: string; alt: string };
        /** Added by a module that labels cart lines (Nebula Pro product labels); absent otherwise. */
        labels?: NftCartItemLabel[];
    }

    /** One label on a cart line: an image when `image` is set, else `text` styled by `class`. */
    interface NftCartItemLabel {
        text: string;
        class: string;
        image: string;
    }

    /** One line item in the wishlist section. */
    interface NftWishlistItem {
        product_id: number;
        product_name: string;
        product_url: string;
        product_price: string;
    }

    /**
     * The private-content sections the storefront header renders.
     *
     * **Every field is optional, and that is not laziness.** These bags arrive from
     * `/customer/section/load` over the network, or from a cold-cache JSON island, or from
     * `localStorage` written by an older version of this theme — none of which this type can
     * promise anything about. A required field here would license deleting the runtime check
     * beside it, and the check is what is actually holding the header up.
     *
     * So: the type says what the storefront *means* by a section, and the narrowing in each
     * component says what it is willing to *trust*. What the type buys is that a misspelt field
     * is a compile error, and that `items` narrows to a known element type instead of `any[]` —
     * which is where the old `Record<string, unknown>` quietly became an implicit cast.
     */
    interface NftCartSection {
        summary_count?: number | string;
        subtotal?: string;
        items?: NftCartItem[];
    }

    interface NftCustomerSection {
        firstname?: string;
        fullname?: string;
        email?: string;
    }

    interface NftWishlistSection {
        counter?: string;
        items?: NftWishlistItem[];
    }

    interface NftCompareProductsSection {
        count?: number | string;
        listUrl?: string;
        items?: unknown[];
    }

    /** Section name → its shape. The names are Magento's, hyphen and all. */
    interface NftCustomerDataSections {
        cart: NftCartSection;
        customer: NftCustomerSection;
        wishlist: NftWishlistSection;
        'compare-products': NftCompareProductsSection;
    }

    /** The customerData store (web/ts/store/customer-data.ts) as seen by components. */
    interface CustomerDataStore {
        /** A known section, typed. */
        get<K extends keyof NftCustomerDataSections>(section: K): NftCustomerDataSections[K];
        /** Any other section Magento ships, or a module's own. */
        get(section: string): Record<string, unknown>;
        /** Refetch the named sections (all header sections when omitted). */
        reload(names?: string[]): Promise<void>;
        /** Sections whose latest reload failed; cleared when the next reload starts. */
        readonly failed: string[];
        [key: string]: unknown;
    }

    /**
     * Alpine magic properties available on a component's `this` at runtime.
     * Applied to `this` (not the return value) via AlpineComponent<T> below, so
     * components don't have to list them in the object they return.
     * Intentionally loose — $store section bags are untyped; tighten in WS3.
     */
    interface AlpineMagics {
        readonly $el: HTMLElement;
        readonly $root: HTMLElement;
        readonly $refs: Record<string, HTMLElement>;
        readonly $store: { customerData: CustomerDataStore } & Record<string, unknown>;
        readonly $data: Record<string, unknown>;
        readonly $event?: Event;
        $dispatch(name: string, detail?: unknown): void;
        $nextTick(callback?: () => void): Promise<void>;
        $watch(path: string, callback: (value: unknown, oldValue: unknown) => void): void;
    }

    /**
     * The return type of an Alpine `x-data` factory: the component's own shape T,
     * with `this` inside its methods carrying the Alpine magics (via ThisType) —
     * so the returned object literal only needs T's own members, while
     * `this.$store`/`this.$el`/… type-check.
     *
     * Every method a template names must be a member of T. Under the CSP build a template
     * expression is parsed, not evaluated, so it can only name things — one statement, no
     * operators worth the name. The logic lives here, and this type is what checks it exists.
     */
    type AlpineComponent<T> = T & ThisType<T & AlpineMagics>;
}

export {};
