/**
 * NFT product-compare header count (Product Compare set).
 *
 * The compare list is per-visitor (uncacheable) but the header is cached, so the
 * count comes from the shared `customerData` Alpine store (see
 * web/ts/store/customer-data.ts), which caches Magento's private-content
 * `compare-products` section. Add/remove/clear happen via native POST (a full
 * navigation that bumps the private-content version — see the compare
 * controllers, all HttpPostActionInterface), so the store reconciles the count
 * on the next page load.
 *
 * Section shape (Magento\Catalog\CustomerData\CompareProducts):
 *   { count, countCaption, listUrl, items: [...], storeId }
 */
export interface CompareComponent {
    readonly count: number;
    readonly listUrl: string;
}

export default function compare(): AlpineComponent<CompareComponent> {
    return {
        get count() {
            const count = this.$store.customerData.get('compare-products').count;
            return typeof count === 'number' ? count : Number(count) || 0;
        },
        get listUrl() {
            const url = this.$store.customerData.get('compare-products').listUrl;
            return typeof url === 'string' ? url : '';
        },
    };
}
