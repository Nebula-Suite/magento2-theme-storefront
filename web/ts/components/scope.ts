/**
 * Generic Alpine component that seeds its reactive state from a JSON island
 * (CSP migration, P2).
 *
 * Under the @alpinejs/csp build, `x-data` must be a bare registered component
 * name — inline object literals like `x-data="{ open: false }"` are not
 * allowed. `nftScope` replaces those ad-hoc inline objects: the initial state
 * is emitted as the FIRST child of the x-data element,
 *
 *   <div x-data="nftScope">
 *     <script type="application/json"><?= json_encode(['open' => false]) ?></script>
 *     …
 *   </div>
 *
 * and init() copies those key/values onto the component instance so they become
 * reactive Alpine state. The other attributes (@click, x-show, :aria-expanded)
 * keep using the plain expression grammar, which the CSP build supports.
 */
import { readConfig } from '../util/config';

export default function scope() {
    return {
        init(this: Record<string, unknown> & { $el: Element }) {
            const seed = readConfig<Record<string, unknown>>(this.$el, {});
            Object.assign(this, seed);
        },
    };
}
