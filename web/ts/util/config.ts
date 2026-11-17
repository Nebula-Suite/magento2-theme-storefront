/**
 * Reads an Alpine component's seed config from a JSON island (CSP migration, P2).
 *
 * Under the @alpinejs/csp build, `x-data` must be a bare registered component
 * name — no arguments, no inline object. So instead of
 * `x-data="nftFoo(<?= json ?>)"`, the config is emitted as the FIRST child of
 * the x-data element:
 *
 *   <div x-data="nftFoo">
 *     <script type="application/json"><?= json ?></script>
 *     …
 *   </div>
 *
 * and the component reads it in init() via readConfig(this.$el, fallback). This
 * keeps NFT's typed "Option A" data contracts (the JSON shape mirrors a TS
 * interface) — only WHERE the JSON is read moves. It is also faster than the old
 * escaped-attribute form (a plain JSON.parse instead of a parsed Alpine
 * expression), which resolves the performance review's x-data-attribute finding.
 */
export function readConfig<T>(el: Element, fallback: T): T {
    const island = el.querySelector(':scope > script[type="application/json"]');
    if (!island || !island.textContent) {
        return fallback;
    }
    try {
        const parsed = JSON.parse(island.textContent);
        return (parsed ?? fallback) as T;
    } catch {
        return fallback;
    }
}
