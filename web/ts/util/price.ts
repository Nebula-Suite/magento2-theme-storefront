/**
 * Shared currency formatter for the catalog components.
 *
 * Mirrors Magento's client-side price formatting: group/decimal symbols and
 * required precision from the locale price format, wrapped in the currency
 * pattern (e.g. "$%s"). Used by nftConfigurable (variant price),
 * nftBundleOptions and nftDownloadableLinks (live totals) so the rule lives once.
 */
export interface PriceFormat {
    requiredPrecision?: number;
    decimalSymbol?: string;
    groupSymbol?: string;
    groupLength?: number;
    pattern?: string;
}

export function formatPrice(
    amount: number,
    priceFormat: PriceFormat = {},
    currencyFormat = ''
): string {
    const precision = priceFormat.requiredPrecision ?? 2;
    const dec = priceFormat.decimalSymbol ?? '.';
    const grp = priceFormat.groupSymbol ?? '';
    const grpLen = priceFormat.groupLength ?? 3;

    const parts = Number(amount).toFixed(precision).split('.');
    let intPart = parts[0];
    if (grp) {
        intPart = intPart.replace(new RegExp('\\B(?=(\\d{' + grpLen + '})+(?!\\d))', 'g'), grp);
    }
    const num = intPart + (parts[1] ? dec + parts[1] : '');

    const wrapper = currencyFormat || priceFormat.pattern || '%s';
    return wrapper.replace('%s', num);
}
