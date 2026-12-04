import { defineConfig } from 'vite';
import tailwindcss from '@tailwindcss/vite';
import { alpineCspFence } from '../tools/alpine-csp-fence.mjs';
import { cssAsciiEscape } from '../tools/css-ascii-escape.mjs';

/*
 * One entry per bundle, emitted only by the templates that use it. Content-hashed output plus
 * the manifest let PHP (Nebula\NftCore\ViewModel\Assets\ViteManifest) resolve an entry to its
 * hashed URL, so a rebuilt bundle is a new URL. The stylesheet is imported by core.ts and
 * extracted to that entry's manifest `css`.
 */
export default defineConfig({
    // alpineCspFence: drop when @alpinejs/csp ships alpinejs/alpine#4935 (see the tool).
    plugins: [alpineCspFence(), tailwindcss(), cssAsciiEscape()],
    // Dev server for HMR (enabled per-store via `bin/magento nebula:nft:vite-hmr
    // --enable`). cors lets the Magento origin load modules cross-origin; origin
    // makes Vite emit absolute URLs for its own assets.
    server: {
        host: 'localhost',
        port: 5173,
        strictPort: true,
        cors: true,
        origin: 'http://localhost:5173',
    },
    build: {
        outDir: 'dist',
        emptyOutDir: true,
        manifest: true,
        // No base-dependent module preload: Magento serves the files and static
        // imports resolve relative to the entry, so Vite's `base` never applies.
        modulePreload: false,
        cssMinify: true,
        rollupOptions: {
            input: {
                'nft-core': 'ts/core.ts',
                'nft-catalog': 'ts/catalog.ts',
                'nft-customer': 'ts/customer.ts',
                'nft-cart': 'ts/cart.ts',
                'nft-orders': 'ts/orders.ts',
            },
            output: {
                entryFileNames: '[name].[hash].js',
                chunkFileNames: 'chunks/[name].[hash].js',
                assetFileNames: '[name].[hash][extname]',
            },
        },
    },
});
