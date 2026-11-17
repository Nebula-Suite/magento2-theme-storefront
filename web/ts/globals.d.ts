/// <reference types="vite/client" />

/**
 * The theme's own ambient declarations.
 *
 * `window.Alpine`, `AlpineComponent<T>`, `AlpineMagics` and `CustomerDataStore` are NOT here:
 * they are the published surface an extension is typed against, and they live in
 * `web/types/nft.d.ts` so a module author can copy one file that has no dependencies. Declaring
 * them in both places would be two definitions free to drift, and the drift would be invisible
 * from inside the theme, where only this copy is ever loaded.
 *
 * That file is pulled in by `tsconfig.json`'s `include` rather than by a triple-slash reference
 * here, which the lint config rejects — and which would have made the theme's own typecheck the
 * only thing loading it, hiding a syntax error in the published file from everyone but us.
 */

import type gallery from './components/gallery';

declare global {
    interface Window {
        /**
         * The nftGallery factory, for a module that extends the gallery rather than copying it.
         * Set by the catalog bundle at its top level, so it is there in every `alpine:init`
         * listener on a page that renders a gallery. Each call returns a fresh component.
         */
        nftGalleryFactory?: typeof gallery;
        /**
         * Registration guards. A feature bundle can be requested by more than one
         * template on a single page (e.g. a category page that also embeds a
         * catalog-product widget emits nft-catalog twice). The browser downloads
         * the file once, but the script body runs per tag; the guard makes the
         * second run a no-op so components register exactly once.
         *
         * A third-party bundle needs its own guard for the same reason — see the
         * extension guide, and `dev/fixtures/Acme_AlpineProbe` for a worked one.
         */
        __nftCatalogReady?: boolean;
        __nftCustomerReady?: boolean;
        __nftCartReady?: boolean;
        __nftOrdersReady?: boolean;
    }
}

export {};
