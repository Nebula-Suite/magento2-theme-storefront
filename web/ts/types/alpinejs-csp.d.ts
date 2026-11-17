/**
 * Type declaration for the CSP build of Alpine (`@alpinejs/csp`), which ships no
 * types of its own but exposes the same API as the standard `alpinejs` package.
 *
 * This file is an ambient module declaration (a *script*, not a module — it has
 * no top-level import/export, so `declare module` is a fresh declaration rather
 * than an augmentation of a non-existent-types package). The `import('alpinejs')`
 * type reference stays type-only, so the file remains a script.
 */
declare module '@alpinejs/csp' {
    const Alpine: import('alpinejs').Alpine;
    export default Alpine;
}
