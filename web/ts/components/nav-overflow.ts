/**
 * NFT menu bar overflow.
 *
 * A one-row menu bar cannot grow, and wrapping its labels runs it under the search and the
 * header actions. The bar keeps every item on one line instead: the items that do not fit are
 * taken out of the row from the end, and a "More" item lists them. The markup is server
 * rendered with both the row and the "More" entries; this only toggles `hidden`.
 *
 * Bound on the <nav>, inside the header's nftNavigation scope, which owns the dropdown state.
 */
export interface NavOverflowComponent {
    observer: ResizeObserver | null;
    init(): void;
    destroy(): void;
    measure(): void;
}

export default function navOverflow(): AlpineComponent<NavOverflowComponent> {
    return {
        observer: null,

        init() {
            this.observer = new ResizeObserver(() => this.measure());
            this.observer.observe(this.$el);
            document.fonts?.ready.then(() => this.measure());
        },
        destroy() {
            this.observer?.disconnect();
        },
        measure() {
            const list = this.$el.querySelector<HTMLElement>('[data-nav-list]');
            const more = list?.querySelector<HTMLElement>('[data-nav-more]');
            if (!list || !more) {
                return;
            }
            const items = [...list.querySelectorAll<HTMLElement>(':scope > [data-nav-item]')];
            const entries = [...more.querySelectorAll<HTMLElement>('[data-nav-more-item]')];
            const overflows = () => list.scrollWidth > list.clientWidth;

            for (const item of items) {
                item.hidden = false;
            }
            more.hidden = true;
            this.$el.dataset.navMeasured = '';
            if (!overflows()) {
                return;
            }
            more.hidden = false;
            let kept = items.length;
            while (kept > 0 && overflows()) {
                kept--;
                items[kept].hidden = true;
            }
            entries.forEach((entry, index) => {
                entry.hidden = index < kept;
            });
        },
    };
}
