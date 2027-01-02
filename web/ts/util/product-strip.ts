/**
 * Shared client-side product strip (recently viewed / recently compared).
 *
 * Both strips are per-visitor, so they are hydrated client-side from
 * localStorage to stay correct under full-page cache (the cached HTML carries
 * no per-visitor product list). Each strip records {id,url,name,amount,image}
 * records (dedupe + cap) and renders an identical Tailwind card; this module
 * holds that one shared record store + card markup so the two strips only
 * differ in their storage key and DOM contract.
 *
 * The amount is kept in the base currency and formatted by the page that shows
 * the strip, from the rate and format it declares (StripMoney), so a card never
 * shows the currency the shopper had when the product was recorded.
 */
import { formatPrice, PriceFormat } from './price';
import { getItem, setItem } from './storage';

/** A product's price in the base currency: its lowest and highest final price. */
export interface StripAmount {
    type: string;
    min: number;
    max: number;
}

/** What the rendering page knows about its currency (ProductStrip::money()). */
export interface StripMoney {
    rate: number;
    priceFormat: PriceFormat;
    pattern: string;
    labels: { from: string; to: string; asLowAs: string; startingAt: string };
}

export interface StripItem {
    id: number;
    url: string;
    name: string;
    amount?: StripAmount;
    /** Formatted price of a record written before amounts were kept. */
    price?: string;
    image: string;
}

/**
 * The card's price text, labelled per product type as core's recently viewed widget labels it.
 *
 * @param {StripItem} item
 * @param {StripMoney | undefined} money
 * @returns {string}
 */
export function stripPrice(item: StripItem, money?: StripMoney): string {
    const amount = item.amount;
    if (!amount) {
        return item.price || '';
    }
    if (!money) {
        return '';
    }
    // Magento rounds a converted price half up to the cent; toFixed alone rounds 86.315 down.
    const format = (base: number): string =>
        formatPrice(Math.round(base * money.rate * 100) / 100, money.priceFormat, money.pattern);
    const hasRange = amount.max > amount.min;
    const { labels } = money;
    switch (amount.type) {
        case 'bundle':
            return hasRange
                ? `${labels.from} ${format(amount.min)} ${labels.to} ${format(amount.max)}`
                : format(amount.min);
        case 'configurable':
            return hasRange ? `${labels.asLowAs} ${format(amount.min)}` : format(amount.min);
        case 'grouped':
            return `${labels.startingAt} ${format(amount.min)}`;
        default:
            return format(amount.min);
    }
}

/**
 * The currency a strip's section declares in data-nft-strip-money.
 *
 * @param {HTMLElement} section
 * @returns {StripMoney | undefined} undefined when missing or malformed, so cards show no price
 */
export function readMoney(section: HTMLElement): StripMoney | undefined {
    try {
        const money = JSON.parse(section.getAttribute('data-nft-strip-money') || '') as StripMoney;
        return money && money.rate > 0 ? money : undefined;
    } catch {
        return undefined;
    }
}

/** Read a strip's stored records, tolerating a cold/corrupt cache. */
export function readStrip(key: string): StripItem[] {
    try {
        const parsed = JSON.parse(getItem(key) || '[]');
        return Array.isArray(parsed) ? parsed : [];
    } catch {
        return [];
    }
}

/**
 * Prepend `additions` (most-recent-first) ahead of the existing records,
 * de-duplicating by id and capping the list, then persist. Consent-gated via
 * the storage helper as a preference (no-op until the visitor allows it).
 */
export function recordStrip(key: string, additions: StripItem[], cap: number): void {
    const seen = new Set<number>();
    const merged: StripItem[] = [];
    for (const item of [...additions, ...readStrip(key)]) {
        if (item && item.id && !seen.has(item.id)) {
            seen.add(item.id);
            merged.push(item);
        }
    }
    setItem(key, JSON.stringify(merged.slice(0, cap)), 'preferences');
}

/**
 * One product card, matching the listing/recently-viewed card markup. Built
 * with the DOM, not string interpolation: attribute values assigned through
 * properties need no escaping, so a product named `24" Monitor` cannot break
 * out of href/src/alt (string building escaped & < > but not quotes).
 */
export function stripCard(item: StripItem, money?: StripMoney): HTMLAnchorElement {
    const link = document.createElement('a');
    link.href = item.url;
    link.className = 'group block';

    const frame = document.createElement('div');
    frame.className = 'aspect-[4/5] overflow-hidden rounded-lg bg-muted/10';
    const img = document.createElement('img');
    img.src = item.image;
    img.alt = item.name;
    // The 4:5 frame sizes the image; these reserve the same ratio.
    img.width = 240;
    img.height = 300;
    img.setAttribute('loading', 'lazy');
    img.className = 'h-full w-full object-cover';
    frame.append(img);

    const name = document.createElement('p');
    name.className = 'mt-2 text-sm text-fg group-hover:underline';
    name.textContent = item.name;

    const price = document.createElement('p');
    price.className = 'text-sm text-muted';
    price.textContent = stripPrice(item, money);

    link.append(frame, name, price);
    return link;
}
