/**
 * NFT configurable product component (PDP polish).
 *
 * Reads the configurable product's jsonConfig and:
 *  - disables option values that cannot combine with the current selection
 *    (so only valid size/color combinations are pickable),
 *  - shows the resolved variant price once all attributes are chosen,
 *  - dispatches the variant image so nftGallery can swap the main image,
 *  - announces every selection change as nft-configurable-selection-changed.
 *
 * The selects also carry name="super_attribute[<id>]" so the native form post
 * works with or without this component.
 */
import { formatPrice } from '../util/price';
import { readConfig } from '../util/config';
import type { CustomOptionsPriceDetail } from './custom-options';
import type { GalleryImage } from './gallery';
import { globals } from '../util/globals';

interface CfgOption {
    id: string;
    label: string;
    products: string[];
}

interface CfgAttribute {
    id: string;
    code: string;
    label: string;
    options: CfgOption[];
}

interface CfgImage {
    img?: string;
    full?: string;
    thumb?: string;
    caption?: string | null;
    position?: string | number | null;
    isMain?: boolean;
    type?: string; // 'image' | 'external-video'
    videoUrl?: string | null; // watch URL as entered in the admin
}

/** One tier of a variant, as Magento's configurable jsonConfig carries it. */
interface TierPriceRow {
    qty: number;
    price: number;
    percentage: number;
}

interface ConfigurableConfig {
    productId?: string | number; // parent id, used to lazy-load the images map
    attributes?: Record<string, CfgAttribute>;
    optionPrices?: Record<
        string,
        { finalPrice: { amount: number }; oldPrice?: { amount: number }; tierPrices?: TierPriceRow[] }
    >;
    /** "Buy %1 for %2 each and save %3%" and its no-saving form, placeholders left in. */
    tierTemplate?: string;
    tierTemplatePlain?: string;
    prices?: { finalPrice?: { amount: number } }; // the parent's own price, before a variant is chosen
    index?: Record<string, Record<string, string>>;
    // With "Display Out of Stock Products" on, `options[].products` also lists
    // out-of-stock variants; `salable` (attrId -> optionId -> ids) lists only
    // the ones that can be bought.
    canDisplayShowOutOfStockStatus?: boolean;
    salable?: Record<string, Record<string, string[]>>;
    defaultValues?: Record<string, string>; // attrId -> optionId, pre-selected when editing a cart line
    stockqty?: Record<string, string>; // simpleId -> "Only N left" (low-stock variants)
    images?: Record<string, CfgImage[]>;
    /** gallery_switch_strategy from view.xml: a variant's images replace the parent's, or go before them. */
    galleryStrategy?: 'replace' | 'prepend';
    currencyFormat?: string;
    priceFormat?: {
        requiredPrecision?: number;
        decimalSymbol?: string;
        groupSymbol?: string;
        groupLength?: number;
    };
}

export interface ConfigurableComponent {
    config: ConfigurableConfig;
    selected: Record<string, string>;
    needsSelection: boolean;
    submitting: boolean;
    /** Surcharge of the custom options filled in (nftCustomOptions). */
    optionsDelta: number;
    /** The same surcharge on the regular price, for the struck-through price. */
    optionsOldDelta: number;
    cardImage: string;
    /** srcset of the card image: the default image's own while it shows, empty for a swapped variant. */
    cardSrcset: string;
    defaultImage: string;
    defaultSrcset: string;
    productUrl: string;
    init(): void;
    buyableProducts(attrId: string, option: CfgOption): string[];
    isAvailable(attrId: string, optionId: string): boolean;
    isMuted(attrId: string, optionId: string): boolean;
    fitsSelection(attrId: string, optionId: string): boolean;
    isSelected(attrId: string, optionId: string): boolean;
    selectedLabel(attrId: string): string;
    selectOption(attrId: string, optionId: string): void;
    readonly simpleId: string | null;
    readonly stockMessage: string;
    readonly variantPrice: string;
    readonly productLink: string;
    readonly isMinimalPrice: boolean;
    matching(except?: string): string[] | null;
    candidates(): string[];
    cheapestAmount(productIds: string[]): number | undefined;
    optionLabel(attrId: string, optionId: string): string;
    readonly variantOldPrice: string;
    /** The chosen variant's tier prices as sentences; empty until a variant is chosen. */
    readonly tierLines: string[];
    readonly allSelected: boolean;
    readonly hasAttributes: boolean;
    validateSubmit(event?: Event): void;
    addToCart(event?: Event): Promise<void>;
    onChange(changedId?: string): void;
    // Internal helpers: deferred variant-image application (listing cards ship
    // without the images map; the media callback / PDP island fills it in).
    imagesReady: boolean;
    imagesPromise: Promise<void> | null;
    applyImages(): void;
    ensureImages(): Promise<void>;
    resolvePartialImage(): string;
    variantImageSource(): CfgImage[] | null;
    /** Main URLs of the image set last sent to the gallery; '' while the parent's set shows. */
    publishedImages: string;
    urlSelection(queryOnly?: boolean): Record<string, string>;
    /** The selection last announced, serialised; a change is only announced when this differs. */
    announced: string;
    announceSelection(changedId: string): void;
}

export default function configurable(): AlpineComponent<ConfigurableComponent> {
    return {
        config: {},
        selected: {},
        announced: '',
        needsSelection: false,
        submitting: false,
        optionsDelta: 0,
        optionsOldDelta: 0,
        cardImage: '',
        cardSrcset: '',
        defaultImage: '',
        defaultSrcset: '',
        productUrl: '',
        // Listing cards ship without the images map (deferred to the media
        // callback); the PDP island carries images inline. imagesReady is true
        // once images are present so we never fetch when they already are.
        imagesReady: false,
        imagesPromise: null,
        publishedImages: '',

        init() {
            // CSP build: x-data is a bare name, so the seed data that used to be
            // passed as arguments is read here instead. The jsonConfig comes from
            // the first-child JSON island (empty {} on the simple add-to-cart card
            // and widget grid, which carry no island); the listing card's default
            // image comes from the data-default-image attribute (absent on the PDP).
            this.config = readConfig<ConfigurableConfig>(this.$el, {});
            this.defaultImage = this.$el.getAttribute('data-default-image') || '';
            this.defaultSrcset = this.$el.getAttribute('data-default-srcset') || '';
            this.productUrl = this.$el.getAttribute('data-product-url') || '';
            // Custom options nested in this scope announce their surcharge.
            this.$el.addEventListener('nft-options-price', (e) => {
                const detail = (e as CustomEvent<CustomOptionsPriceDetail>).detail;
                this.optionsDelta = detail?.delta || 0;
                this.optionsOldDelta = detail?.oldDelta ?? this.optionsDelta;
            });
            this.cardImage = this.defaultImage;
            this.cardSrcset = this.defaultSrcset;
            // PDP islands inline their images; listing cards defer them. Only
            // the listing card (no images, but a productId) needs the callback.
            this.imagesReady = !!(this.config.images && Object.keys(this.config.images).length);

            // Seed from defaultValues (set by the cart-configure block when editing
            // an existing line) so the current variant is pre-selected; else empty.
            const defaults = this.config.defaultValues || {};
            Object.keys(this.config.attributes || {}).forEach((id) => {
                if (!(id in this.selected)) {
                    this.selected[id] = defaults[id] ? String(defaults[id]) : '';
                }
            });
            this.announced = JSON.stringify(this.selected);

            // Luma preselects a variant from `?color=49` or `#93=49` on the product page. On a
            // listing the query is the layered navigation filter, and Hyvä preselects the filtered
            // colour on every tile; the hash there is not ours to read.
            if (Object.keys(defaults).length) {
                return;
            }
            const isCard = this.$el.hasAttribute('data-default-image');
            let preselected = 0;
            Object.entries(this.urlSelection(isCard)).forEach(([attrId, optionId]) => {
                if (this.fitsSelection(attrId, optionId)) {
                    this.selected[attrId] = optionId;
                    preselected++;
                }
            });
            // Core's swatch image plugin already paints a filtered tile in the filtered colour, so
            // a card needs no image fetch; one per tile would fire all at once.
            if (preselected && !isCard) {
                this.$nextTick(() => this.onChange());
            }
        },

        // Attribute id -> option id from the query string, then the hash (which
        // wins, as in Luma). Keys may be an attribute code or its id.
        urlSelection(queryOnly = false) {
            const attributes = this.config.attributes || {};
            const byKey: Record<string, string> = {};
            Object.values(attributes).forEach((a) => {
                byKey[String(a.id)] = String(a.id);
                byKey[a.code] = String(a.id);
            });
            const result: Record<string, string> = {};
            const parts = [window.location.search.slice(1)];
            if (!queryOnly) {
                parts.push(window.location.hash.slice(1));
            }
            parts.forEach((part) => {
                new URLSearchParams(part).forEach((value, key) => {
                    const attrId = byKey[key];
                    if (attrId && value) {
                        result[attrId] = value;
                    }
                });
            });
            return result;
        },

        buyableProducts(attrId, option) {
            if (!this.config.canDisplayShowOutOfStockStatus) {
                return option.products;
            }
            return this.config.salable?.[attrId]?.[option.id] ?? [];
        },

        // Offered at all: some buyable variant has this option. An option that only clashes with a
        // choice on another attribute stays available; picking it clears that choice (onChange).
        isAvailable(attrId, optionId) {
            const option = (this.config.attributes?.[attrId]?.options || []).find((o) => o.id === optionId);
            return !!option && this.buyableProducts(attrId, option).length > 0;
        },

        // Shown as unavailable: no buyable variant has it together with the choices on the other
        // attributes, as Luma greys it out. It stays clickable while isAvailable() holds.
        isMuted(attrId, optionId) {
            return !this.fitsSelection(attrId, optionId);
        },

        // Combines with the current choices on the other attributes into a buyable variant.
        fitsSelection(attrId, optionId) {
            const attributes = this.config.attributes || {};
            const option = (attributes[attrId]?.options || []).find((o) => o.id === optionId);
            if (!option) {
                return false;
            }
            const own = this.buyableProducts(attrId, option);
            const allowed = this.matching(attrId);
            return allowed === null ? own.length > 0 : own.some((p) => allowed.includes(p));
        },

        isSelected(attrId, optionId) {
            return this.selected[attrId] === optionId;
        },

        // The chosen option's label, shown after the attribute name ("Color: Red"); '' before a choice.
        selectedLabel(attrId) {
            const chosen = this.selected[attrId];
            if (!chosen) {
                return '';
            }
            return (this.config.attributes?.[attrId]?.options || []).find((o) => o.id === chosen)?.label || '';
        },

        // Swatch radio change: select an available option, then revalidate.
        selectOption(attrId, optionId) {
            if (!this.isAvailable(attrId, optionId)) {
                return;
            }
            this.selected[attrId] = optionId;
            this.needsSelection = false;
            this.onChange(attrId);
        },

        get allSelected() {
            return Object.keys(this.config.attributes || {}).every((a) => !!this.selected[a]);
        },

        get hasAttributes() {
            return Object.keys(this.config.attributes || {}).length > 0;
        },

        // Swatch radios are required natively; a dropdown attribute is not, so guard submit here.
        validateSubmit(event?: Event) {
            const ev = event ?? (this.$event as Event | undefined);
            // Saving to the wishlist submits this form too, and an unfinished choice may be saved.
            if ((ev as SubmitEvent | undefined)?.submitter?.hasAttribute('formnovalidate')) {
                return;
            }
            if (!this.allSelected) {
                ev?.preventDefault();
                this.needsSelection = true;
            }
        },

        // Add to cart from a listing card without leaving the page. Mirrors
        // Magento's catalog-add-to-cart: post the form (super_attribute pulled
        // from the swatch selection), then refresh the minicart and surface the
        // session message. Configurable cards require a full selection first.
        async addToCart(event?: Event) {
            const ev = event ?? (this.$event as Event | undefined);
            ev?.preventDefault();
            if (this.hasAttributes && !this.allSelected) {
                this.needsSelection = true;
                return;
            }
            if (this.submitting) {
                return;
            }
            const form = (ev?.currentTarget ?? this.$el) as HTMLFormElement;
            const data = new FormData(form);
            Object.entries(this.selected).forEach(([attrId, value]) => {
                if (value) {
                    data.set(`super_attribute[${attrId}]`, value);
                }
            });

            this.submitting = true;
            try {
                const res = await fetch(form.action, {
                    method: 'POST',
                    headers: { 'X-Requested-With': 'XMLHttpRequest' },
                    credentials: 'same-origin',
                    body: data,
                });
                // fetch() resolves on HTTP errors: without this check a 400/500
                // fell through to nft-cart-updated and the shopper was told the
                // product was added (T-10).
                if (!res.ok) {
                    this.$dispatch('nft-message', {
                        type: 'error',
                        text: globals().i18n.addToCartFailed,
                    });
                    return;
                }
                let json: { backUrl?: string; product?: { statusText?: string } } = {};
                try {
                    json = await res.json();
                } catch {
                    // Empty or non-JSON body (stay-on-page default returns {}).
                }
                // Store config may force a redirect to the cart page.
                if (json && json.backUrl) {
                    window.location.assign(json.backUrl);
                    return;
                }
                // The customerData store listens for nft-cart-updated: it
                // refreshes the cart section and flashes the server's
                // "added to cart" message (with a fallback), so this component
                // no longer fetches sections itself.
                this.$dispatch('nft-cart-updated');
            } catch {
                this.$dispatch('nft-message', {
                    type: 'error',
                    text: globals().i18n.addToCartFailed,
                });
            } finally {
                this.submitting = false;
            }
        },

        get simpleId() {
            const attrIds = Object.keys(this.config.attributes || {});
            if (!attrIds.length || attrIds.some((a) => !this.selected[a])) {
                return null;
            }
            const index = this.config.index || {};
            return (
                Object.keys(index).find((pid) =>
                    attrIds.every((a) => String(index[pid][a]) === String(this.selected[a]))
                ) || null
            );
        },

        get tierLines() {
            const sid = this.simpleId;
            const tiers = sid ? this.config.optionPrices?.[sid]?.tierPrices || [] : [];
            const full = this.config.tierTemplate || 'Buy %1 for %2 each and save %3%';
            const plain = this.config.tierTemplatePlain || 'Buy %1 for %2 each';
            return tiers.map((tier) => {
                const price = formatPrice(tier.price, this.config.priceFormat, this.config.currencyFormat);
                const template = tier.percentage > 0 ? full : plain;
                return template
                    .replace('%1', String(tier.qty))
                    .replace('%2', price)
                    .replace('%3', String(Math.round(tier.percentage)));
            });
        },

        // A listing tile's product URL with its chosen options as a query (?color=56), so the product
        // page opens preselected; urlSelection() reads attribute codes back on the other side.
        get productLink() {
            const attributes = this.config.attributes || {};
            const params = Object.keys(attributes)
                .filter((id) => this.selected[id])
                .map((id) => `${encodeURIComponent(attributes[id].code)}=${encodeURIComponent(this.selected[id])}`);
            if (!this.productUrl || !params.length) {
                return this.productUrl;
            }
            return this.productUrl + (this.productUrl.includes('?') ? '&' : '?') + params.join('&');
        },

        // Buyable variants that match every choice, leaving out the one on `except`; null when no choice counts.
        matching(except) {
            const attributes = this.config.attributes || {};
            let ids: string[] | null = null;
            for (const attrId of Object.keys(attributes)) {
                const chosen = this.selected[attrId];
                if (attrId === except || !chosen) {
                    continue;
                }
                const option = attributes[attrId].options.find((o) => o.id === chosen);
                const products = option ? this.buyableProducts(attrId, option) : [];
                ids = ids === null ? products.slice() : ids.filter((p) => products.includes(p));
            }
            return ids;
        },

        // Buyable variants that match every choice made so far; empty before any choice.
        candidates() {
            return this.matching() ?? [];
        },

        cheapestAmount(productIds) {
            const amounts = productIds
                .map((id) => this.config.optionPrices?.[id]?.finalPrice?.amount)
                .filter((a): a is number => typeof a === 'number');
            return amounts.length ? Math.min(...amounts) : undefined;
        },

        // A partial choice shows its cheapest matching variant, labelled "As low as" only while prices differ.
        get isMinimalPrice() {
            if (this.simpleId) {
                return false;
            }
            const ids = this.candidates();
            const cheapest = this.cheapestAmount(ids);
            return cheapest !== undefined && ids.some((id) => (this.config.optionPrices?.[id]?.finalPrice?.amount ?? cheapest) > cheapest + 0.005);
        },

        // A dropdown option's label with the difference its cheapest variant makes: "M (+$2.50)". As in
        // core's configurable.js, choices on the other attributes narrow both sides of the difference.
        optionLabel(attrId, optionId) {
            const option = (this.config.attributes?.[attrId]?.options || []).find((o) => o.id === optionId);
            if (!option) {
                return '';
            }
            const own = this.buyableProducts(attrId, option);
            const allowed = this.matching(attrId);
            const base = allowed === null ? this.config.prices?.finalPrice?.amount : this.cheapestAmount(allowed);
            const price = this.cheapestAmount(allowed === null ? own : own.filter((p) => allowed.includes(p)));
            if (base === undefined || price === undefined || Math.abs(price - base) < 0.005) {
                return option.label;
            }
            const diff = formatPrice(Math.abs(price - base), this.config.priceFormat, this.config.currencyFormat);
            return `${option.label} (${price > base ? '+' : '-'}${diff})`;
        },

        get variantPrice() {
            const sid = this.simpleId;
            const op = sid ? this.config.optionPrices?.[sid] : null;
            const partial = op ? undefined : this.cheapestAmount(this.candidates());
            // Before a variant is chosen, a surcharge still moves the parent's price.
            const amount = op
                ? op.finalPrice.amount
                : partial !== undefined
                  ? partial
                  : this.optionsDelta
                    ? this.config.prices?.finalPrice?.amount
                    : undefined;
            if (amount === undefined) {
                return '';
            }
            return formatPrice(amount + this.optionsDelta, this.config.priceFormat, this.config.currencyFormat);
        },

        // The variant's regular price, only when it is on special: Luma strikes
        // it through beside the final price. Options add their regular-price amount here.
        get variantOldPrice() {
            const sid = this.simpleId;
            const op = sid ? this.config.optionPrices?.[sid] : null;
            if (!op || !op.oldPrice || op.oldPrice.amount <= op.finalPrice.amount) {
                return '';
            }
            return formatPrice(op.oldPrice.amount + this.optionsOldDelta, this.config.priceFormat, this.config.currencyFormat);
        },

        // Per-variant low-stock message ("Only N left") for the resolved variant,
        // pre-translated server-side; empty until a low-stock variant is selected.
        get stockMessage() {
            const sid = this.simpleId;
            return (sid && this.config.stockqty?.[sid]) || '';
        },

        onChange(changedId = '') {
            // Edge case: changing one attribute can make a selection on another
            // attribute invalid (a combo that does not exist). Clear any other
            // selected option that no longer fits. Loop until stable for
            // products with three or more attributes.
            let dirty = true;
            let guard = 0;
            while (dirty && guard++ < 5) {
                dirty = false;
                for (const attrId of Object.keys(this.config.attributes || {})) {
                    if (attrId === changedId) {
                        continue;
                    }
                    if (this.selected[attrId] && !this.fitsSelection(attrId, this.selected[attrId])) {
                        this.selected[attrId] = '';
                        dirty = true;
                    }
                }
            }

            // The images map may be deferred (listing card): fetch it on the
            // first swatch touch, then re-apply so the card image updates when
            // it arrives. Applies immediately with whatever is already loaded.
            if (!this.imagesReady && this.config.productId != null) {
                this.ensureImages().then(() => this.applyImages());
            }
            this.applyImages();
            this.announceSelection(changedId);
        },

        // Tell listeners outside the component what the shopper now has chosen. Here rather than
        // in applyImages(), which runs twice on a listing card whose images arrive late.
        announceSelection(changedId) {
            const snapshot = JSON.stringify(this.selected);
            if (snapshot === this.announced) {
                return;
            }
            this.announced = snapshot;
            this.$dispatch('nft-configurable-selection-changed', {
                productId: this.config.productId != null ? String(this.config.productId) : null,
                attributeId: changedId || null,
                selected: { ...this.selected },
                childProductId: this.simpleId,
            } as NftConfigurableSelectionChangedDetail);
        },

        // Resolve the current selection to an image set and publish it: the PDP
        // gallery (via nft-variant-images) and the listing card image both swap.
        // A selection that no longer resolves sends nft-variant-images-reset, so
        // the gallery goes back to the parent's images. Listing cards keep their
        // images to themselves: a tile on a PDP must not swap the PDP's gallery.
        applyImages() {
            const isCard = this.$el.hasAttribute('data-default-image');
            const source = isCard ? null : this.variantImageSource();
            const images = source ? toGalleryImages(source) : [];
            const key = images.map((i) => i.main).join('\n');
            if (key !== this.publishedImages) {
                this.publishedImages = key;
                if (images.length) {
                    this.$dispatch('nft-variant-images', {
                        images,
                        strategy: this.config.galleryStrategy || 'replace',
                    });
                } else {
                    this.$dispatch('nft-variant-images-reset');
                }
            }

            // Listing card: swap the card image as soon as any attribute (e.g. a
            // colour) is chosen, using a variant that matches the current partial
            // selection. Falls back to the product's default image.
            const partial = this.resolvePartialImage();
            this.cardImage = partial || this.defaultImage;
            // A variant image has no srcset of its own; a stale one would beat the new src.
            this.cardSrcset = this.cardImage === this.defaultImage ? this.defaultSrcset : '';
        },

        // Lazily fetch the deferred variant images for a listing card (the
        // nft/product/media callback), merge them into the config, and cache the
        // in-flight promise so concurrent swatch clicks share one request.
        ensureImages(): Promise<void> {
            if (this.imagesReady) {
                return Promise.resolve();
            }
            if (!this.imagesPromise) {
                const url = new URL('nft/product/media', globals().baseUrl);
                url.searchParams.set('id', String(this.config.productId));
                this.imagesPromise = fetch(url.toString(), {
                    headers: { 'X-Requested-With': 'XMLHttpRequest' },
                    credentials: 'same-origin',
                })
                    .then((r) => r.json())
                    .then((json: { images?: Record<string, CfgImage[]> }) => {
                        this.config.images = json.images || {};
                    })
                    .catch(() => {
                        // Keep the default image on failure; don't retry in a loop.
                    })
                    .finally(() => {
                        this.imagesReady = true;
                    });
            }
            return this.imagesPromise;
        },

        // The resolved variant's images. On a partial selection (a colour but no
        // size yet), the images the matching variants all share, taken from the
        // first of them as Magento does; none while they differ.
        variantImageSource() {
            const images = this.config.images || {};
            const sid = this.simpleId;
            if (sid) {
                return images[sid]?.length ? images[sid] : null;
            }
            const index = this.config.index || {};
            const chosen = Object.keys(this.selected).filter((a) => this.selected[a]);
            if (!chosen.length) {
                return null;
            }
            const sets = Object.keys(index)
                .filter((pid) => chosen.every((a) => String(index[pid][a]) === String(this.selected[a])))
                .map((pid) => images[pid])
                .filter((set): set is CfgImage[] => !!set?.length);
            const signature = (set: CfgImage[]) => set.map((i) => i.img || i.full || i.thumb).join('\n');
            return sets.length && sets.every((set) => signature(set) === signature(sets[0])) ? sets[0] : null;
        },

        // not part of the public interface, used internally
        resolvePartialImage(): string {
            const index = this.config.index || {};
            const sel = this.selected;
            const chosen = Object.keys(sel).filter((a) => sel[a]);
            if (!chosen.length) {
                return '';
            }
            const pid = Object.keys(index).find((p) =>
                chosen.every((a) => String(index[p][a]) === String(sel[a]))
            );
            if (!pid) {
                return '';
            }
            const imgs = this.config.images?.[pid];
            if (!imgs || !imgs.length) {
                return '';
            }
            const main = imgs.find((i) => i.isMain) || imgs[0];
            return main.img || main.full || main.thumb || '';
        },

    };
}

/**
 * Map core's variant image rows onto the gallery's image shape: main image
 * first, then by position, as the parent's gallery is ordered.
 *
 * @param {CfgImage[]} source Rows of jsonConfig.images for one variant.
 * @returns {GalleryImage[]} The set nftGallery displays.
 */
function toGalleryImages(source: CfgImage[]): GalleryImage[] {
    return source
        .map((row, order) => ({ row, order }))
        .sort((a, b) =>
            Number(!!b.row.isMain) - Number(!!a.row.isMain)
            || (Number(a.row.position) || 0) - (Number(b.row.position) || 0)
            || a.order - b.order)
        .map(({ row }) => {
            const image: GalleryImage = {
                main: row.img || row.full || row.thumb || '',
                full: row.full || row.img || row.thumb || '',
                thumb: row.thumb || row.img || row.full || '',
                caption: row.caption || '',
                media_type: row.type === 'external-video' ? 'external-video' : 'image',
            };
            const focus = splitFocus(image.caption);
            image.caption = focus.caption;
            if (focus.focus) {
                image.focus = focus.focus;
            }
            if (image.media_type === 'external-video' && row.videoUrl) {
                image.video_url = toEmbedUrl(row.videoUrl);
                image.provider = row.videoUrl.includes('vimeo') ? 'vimeo' : 'youtube';
            }
            return image;
        });
}

/**
 * Split a leading `focus:x,y` token off a label; mirrors GalleryData::focus for the parent's gallery.
 *
 * @param {string} label Image label as entered in the admin.
 * @returns {{caption: string, focus?: string}} The label without the token, and the object-position value when valid.
 */
function splitFocus(label: string): { caption: string; focus?: string } {
    if (!label.startsWith('focus:')) {
        return { caption: label };
    }
    const rest = label.slice('focus:'.length);
    const match = rest.match(/^\s*(\d+(?:\.\d+)?)\s*,\s*(\d+(?:\.\d+)?)(?=\s|$)([\s\S]*)$/);
    if (!match) {
        return { caption: rest.replace(/^\S*/, '').trim() };
    }
    const [x, y] = [Number(match[1]), Number(match[2])];
    return { caption: match[3].trim(), focus: x <= 100 && y <= 100 ? `${x}% ${y}%` : undefined };
}

/**
 * The iframe form of a video watch URL; mirrors GalleryData::toEmbedUrl for the parent's gallery.
 *
 * @param {string} url Watch URL (youtube.com/watch?v=, youtu.be/, vimeo.com/).
 * @returns {string} Embeddable URL, or the input when the host is unknown.
 */
function toEmbedUrl(url: string): string {
    const youtube = url.match(/(?:youtube\.com\/watch\?v=|youtu\.be\/)([\w-]+)/);
    if (youtube) {
        return `https://www.youtube-nocookie.com/embed/${youtube[1]}`;
    }
    const vimeo = url.match(/vimeo\.com\/(?:video\/)?(\d+)/);
    return vimeo ? `https://player.vimeo.com/video/${vimeo[1]}` : url;
}
