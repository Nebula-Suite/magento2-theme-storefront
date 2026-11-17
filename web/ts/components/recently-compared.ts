/**
 * NFT recently-compared strip (Magento_Reports parity) — vanilla, no Alpine.
 *
 * The vendor "recently compared products" widget is a per-visitor, server-
 * rendered block backed by the report_compared_product_index table + a cookie —
 * so it is uncacheable and never survives full-page cache. NFT re-implements it
 * fully client-side, mirroring the recently-viewed strip (shared store + card in
 * util/product-strip): the compare page carries every currently-compared product
 * in a data island; this records them in localStorage (dedupe + cap) and renders
 * the strip of products you compared before.
 *
 * "Recently compared" therefore means "seen on your compare page" — the compare
 * page is the one surface that carries the rich {url,name,amount,image} the card
 * needs (the compare-products customerData section only has id/url/name). A
 * product added to compare but never actually compared (compare page unvisited)
 * is intentionally not recorded.
 *
 * Markup contract:
 *   compare page — record island (all current compare items):
 *     <div data-nft-rc-record='[{"id","url","name","amount","image"}, …]' hidden>
 *   any page — render section (excludes the ids already shown on this page):
 *     <section data-nft-recently-compared data-nft-rc-exclude="1,2,3" data-nft-strip-money='{…}' hidden>
 *       <div data-nft-rc-grid></div>
 *     </section>
 */
import { StripItem, readMoney, readStrip, recordStrip, stripCard } from '../util/product-strip';

const KEY = 'nft_recently_compared';
const CAP = 8;
const SHOWN = 4;

export default function initRecentlyCompared(): void {
    // Record the products currently on the compare page (if this is that page).
    const record = document.querySelector<HTMLElement>('[data-nft-rc-record]');
    if (record) {
        try {
            const current = JSON.parse(record.getAttribute('data-nft-rc-record') || '[]') as StripItem[];
            if (Array.isArray(current) && current.length) {
                recordStrip(KEY, current, CAP);
            }
        } catch {
            /* malformed island — skip recording */
        }
    }

    // Render the strip, excluding whatever products this page already lists
    // (the current compare set, or the current PDP product).
    const section = document.querySelector<HTMLElement>('[data-nft-recently-compared]');
    const grid = section?.querySelector<HTMLElement>('[data-nft-rc-grid]');
    if (!section || !grid) {
        return;
    }
    const exclude = new Set(
        (section.getAttribute('data-nft-rc-exclude') || '')
            .split(',')
            .map((id) => Number(id))
            .filter((id) => id > 0),
    );
    const items = readStrip(KEY)
        .filter((i) => !exclude.has(i.id))
        .slice(0, SHOWN);
    if (!items.length) {
        return; // stays hidden — no empty strip
    }
    const money = readMoney(section);
    grid.replaceChildren(...items.map((item) => stripCard(item, money)));
    section.hidden = false;
}
