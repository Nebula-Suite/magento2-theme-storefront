/**
 * NFT recently-viewed strip (Tier 1 set #9) — vanilla, no Alpine.
 *
 * Replaces the vendor RequireJS recently-viewed widget + its localStorage/beacon
 * machinery. The PDP carries the current product's display fields in a data
 * island; this records them in localStorage (dedupe + cap) and renders the strip
 * of previously-viewed products. Fully client-side, so it is correct under full
 * page cache (the cached HTML carries no per-visitor product list). The record
 * store + card markup are shared with the recently-compared strip (util/product-strip).
 *
 * Markup contract (PDP):
 *   <div data-nft-rv-record='{"id","url","name","amount","image"}' hidden>  current product
 *   <section data-nft-recently-viewed data-nft-rv-current="<id>" data-nft-strip-money='{…}' hidden>
 *     <div data-nft-rv-grid></div>
 *   </section>
 */
import { StripItem, readMoney, readStrip, recordStrip, stripCard } from '../util/product-strip';

const KEY = 'nft_recently_viewed';
const CAP = 8;
const SHOWN = 4;

export default function initRecentlyViewed(): void {
    // Record the current product (if this is a PDP), most-recent first.
    const record = document.querySelector<HTMLElement>('[data-nft-rv-record]');
    if (record) {
        try {
            const current = JSON.parse(record.getAttribute('data-nft-rv-record') || '') as StripItem;
            if (current && current.id) {
                recordStrip(KEY, [current], CAP);
            }
        } catch {
            /* malformed island — skip recording */
        }
    }

    // Render the strip, excluding whatever product the page is currently showing.
    const section = document.querySelector<HTMLElement>('[data-nft-recently-viewed]');
    const grid = section?.querySelector<HTMLElement>('[data-nft-rv-grid]');
    if (!section || !grid) {
        return;
    }
    const currentId = Number(section.getAttribute('data-nft-rv-current')) || 0;
    const items = readStrip(KEY)
        .filter((i) => i.id !== currentId)
        .slice(0, SHOWN);
    if (!items.length) {
        return; // stays hidden — no empty strip
    }
    const money = readMoney(section);
    grid.replaceChildren(...items.map((item) => stripCard(item, money)));
    section.hidden = false;
}
