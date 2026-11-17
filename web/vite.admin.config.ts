import { defineConfig } from 'vite';

/*
 * Admin bundle for the CMS-JIT browser compiler (WS4c).
 *
 * A second, separate config rather than another entry in vite.config.ts, because this build has
 * almost nothing in common with the theme build: it emits ONE unhashed file into a different
 * package, it must not go through the Tailwind Vite plugin (Tailwind is the payload here, not
 * the styler), and its output is resolved by Magento's static pipeline rather than by the Vite
 * manifest. Sharing a config would mean every theme build also rewrote a file in another
 * package.
 *
 * It builds from THIS project on purpose: the whole promise of the CLI compiler is that an
 * authored `mt-*` spacing utility compiles like a template's, and the only way to keep that promise in a
 * browser is to ship the Tailwind this project has locked.
 *
 * The name is stable and unhashed because Magento owns cache busting for static files (the
 * `version<N>` segment). A content hash here would leave the PHP side guessing at a filename.
 */
const OUT = '../../magento2-nft-pro/view/adminhtml/web/js';

export default defineConfig({
    build: {
        outDir: OUT,
        // The directory is a package's committed source, not a build scratch space.
        emptyOutDir: false,
        manifest: false,
        target: 'es2022',
        minify: 'esbuild',
        rollupOptions: {
            // Keep the entry's exports. It is a module script in the admin, where nothing
            // imports it — but `tools/cms-jit-parity.mjs` imports this exact file to compile the
            // probe list, which is what makes the gate test the ARTEFACT rather than a
            // re-bundled copy of the source. Without this, Vite treats the entry as an app and
            // tree-shakes `compileClasses` away.
            preserveEntrySignatures: 'allow-extension',
            input: { 'nft-cms-jit': 'ts/admin/cms-jit.ts' },
            output: {
                format: 'es',
                banner: '/*! Bundles Tailwind CSS (MIT), Copyright (c) Tailwind Labs, Inc. See THIRD-PARTY-NOTICES.md in the package root. */',
                entryFileNames: '[name].js',
                // One file: Magento serves this from a module's web/, where a chunk sitting
                // beside the entry is one more thing to keep deployed and cache-busted.
                inlineDynamicImports: true,
            },
        },
    },
});
