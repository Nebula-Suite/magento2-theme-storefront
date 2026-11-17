/**
 * Configurable component, selection half (the add-to-cart half lives in
 * configurable-add-to-cart.spec.ts): option availability from the jsonConfig
 * index, invalid-combo clearing on change, variant price and stock message
 * resolution, and the variant/card image pipeline with the deferred
 * listing-card images map. Also the Luma behaviours: out-of-stock variants
 * shown but not buyable, preselect from the URL, and the struck-through
 * regular price of a variant on special.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Two attributes, three variants — blue medium does not exist:
 *   simple 1 = red  small,  simple 2 = red medium,  simple 3 = blue small.
 */
const CONFIG = {
    productId: 5,
    attributes: {
        '93': {
            id: '93',
            code: 'color',
            label: 'Color',
            options: [
                { id: '10', label: 'Red', products: ['1', '2'] },
                { id: '20', label: 'Blue', products: ['3'] },
                { id: '30', label: 'Ghost', products: [] },
            ],
        },
        '145': {
            id: '145',
            code: 'size',
            label: 'Size',
            options: [
                { id: '40', label: 'S', products: ['1', '3'] },
                { id: '50', label: 'M', products: ['2'] },
            ],
        },
    },
    index: {
        '1': { '93': '10', '145': '40' },
        '2': { '93': '10', '145': '50' },
        '3': { '93': '20', '145': '40' },
    },
    optionPrices: {
        '1': { finalPrice: { amount: 42 } },
        '2': { finalPrice: { amount: 44.5 } },
        '3': { finalPrice: { amount: 42 } },
    },
    stockqty: { '3': 'Only 2 left' },
    images: {
        '1': [
            { thumb: '/v1-thumb.jpg', caption: 'Red S extra' },
            { img: '/v1-main.jpg', thumb: '/v1-thumb.jpg', caption: 'Red S', isMain: true },
        ],
    },
    priceFormat: { requiredPrecision: 2, decimalSymbol: '.', groupSymbol: ',' },
    currencyFormat: '$%s',
};

interface FetchCall {
    url: string;
    resolve(body: unknown): void;
    reject(err: unknown): void;
}

let calls: FetchCall[];
let dispatched: Array<{ event: string; detail?: unknown }>;

const settle = () => new Promise((r) => setTimeout(r, 0));

/** Globals island + fetch stub + a component seeded from its own island. */
async function setup(config: Record<string, unknown> | null = CONFIG, attrs: Record<string, string> = {}) {
    document.body.innerHTML = '';
    const island = document.createElement('script');
    island.id = 'nft-globals';
    island.type = 'application/json';
    island.textContent = JSON.stringify({ baseUrl: 'https://example.test/' });
    document.body.append(island);

    calls = [];
    vi.stubGlobal('fetch', vi.fn((url: string) => new Promise((resolve, reject) => {
        calls.push({
            url,
            resolve: (body) => resolve({ ok: true, json: () => Promise.resolve(body) } as Response),
            reject,
        });
    })));

    const el = document.createElement('div');
    Object.entries(attrs).forEach(([name, value]) => el.setAttribute(name, value));
    if (config) {
        el.innerHTML = `<script type="application/json">${JSON.stringify(config)}</script>`;
    }
    document.body.append(el);

    // globals() memoises the island, so each test needs a fresh module graph.
    vi.resetModules();
    const configurable = (await import('../../ts/components/configurable')).default;
    const component = configurable() as any;
    component.$el = el;
    dispatched = [];
    component.$dispatch = (event: string, detail?: unknown) => dispatched.push({ event, detail });
    component.$nextTick = (cb?: () => void) => {
        cb?.();
        return Promise.resolve();
    };
    component.init();
    return component;
}

afterEach(() => {
    vi.unstubAllGlobals();
    window.history.replaceState(null, '', '/');
});

beforeEach(() => {
    document.body.innerHTML = '';
});

describe('init', () => {
    it('seeds empty selections for every attribute', async () => {
        const c = await setup();
        expect(c.selected).toEqual({ '93': '', '145': '' });
        expect(c.hasAttributes).toBe(true);
        expect(c.allSelected).toBe(false);
    });

    it('pre-selects from defaultValues when editing a cart line', async () => {
        const c = await setup({ ...CONFIG, defaultValues: { '93': '10', '145': '50' } });
        expect(c.selected).toEqual({ '93': '10', '145': '50' });
        expect(c.allSelected).toBe(true);
        expect(c.simpleId).toBe('2');
    });

    it('is inert on a simple card without an island', async () => {
        const c = await setup(null);
        expect(c.hasAttributes).toBe(false);
        expect(c.allSelected).toBe(true);
        expect(c.simpleId).toBeNull();
        expect(c.variantPrice).toBe('');
    });

    it('reads the listing card default image', async () => {
        const c = await setup(CONFIG, { 'data-default-image': '/default.jpg' });
        expect(c.cardImage).toBe('/default.jpg');
    });
});

describe('card srcset (Nebula Image fills it, Free leaves it empty)', () => {
    const attrs = { 'data-default-image': '/default.jpg', 'data-default-srcset': '/default-1.jpg 1w, /default-2.jpg 2w' };

    it('starts with the default image srcset', async () => {
        const c = await setup(CONFIG, attrs);
        expect(c.cardSrcset).toBe(attrs['data-default-srcset']);
    });

    it('is empty when the card ships no srcset (Free install)', async () => {
        const c = await setup(CONFIG, { 'data-default-image': '/default.jpg' });
        expect(c.cardSrcset).toBe('');
    });

    it('drops the srcset while a variant image shows, so the swapped src wins', async () => {
        const c = await setup(CONFIG, attrs);
        c.selectOption('93', '10'); // simple 1 carries images
        expect(c.cardImage).toBe('/v1-main.jpg');
        expect(c.cardSrcset).toBe('');
    });

    it('keeps the default srcset when the matched variant has no images', async () => {
        const c = await setup(CONFIG, attrs);
        c.selectOption('93', '20'); // simple 3, no images entry
        expect(c.cardImage).toBe('/default.jpg');
        expect(c.cardSrcset).toBe(attrs['data-default-srcset']);
    });
});

describe('productLink (a tile carries its choice to the product page)', () => {
    it('is the plain product URL until something is chosen', async () => {
        const c = await setup(CONFIG, { 'data-default-image': '/d.jpg', 'data-product-url': 'https://example.test/tee.html' });
        expect(c.productLink).toBe('https://example.test/tee.html');
    });

    it('adds each chosen option by attribute code, as the product page reads them', async () => {
        const c = await setup(CONFIG, { 'data-default-image': '/d.jpg', 'data-product-url': 'https://example.test/tee.html' });
        c.selectOption('93', '10');
        expect(c.productLink).toBe('https://example.test/tee.html?color=10');
        c.selectOption('145', '50');
        expect(c.productLink).toBe('https://example.test/tee.html?color=10&size=50');
    });

    it('joins an existing query with &', async () => {
        const c = await setup(CONFIG, { 'data-default-image': '/d.jpg', 'data-product-url': 'https://example.test/tee.html?utm=x' });
        c.selectOption('93', '20');
        expect(c.productLink).toBe('https://example.test/tee.html?utm=x&color=20');
    });

    it('is empty without a product URL (the product page itself)', async () => {
        const c = await setup();
        c.selectOption('93', '10');
        expect(c.productLink).toBe('');
    });
});

describe('isAvailable', () => {
    it('offers every option with products before anything is selected', async () => {
        const c = await setup();
        expect(c.isAvailable('93', '10')).toBe(true);
        expect(c.isAvailable('93', '20')).toBe(true);
        expect(c.isAvailable('145', '50')).toBe(true);
    });

    it('never offers an option with no products', async () => {
        const c = await setup();
        expect(c.isAvailable('93', '30')).toBe(false);
    });

    it('never offers an unknown option', async () => {
        const c = await setup();
        expect(c.isAvailable('93', '99')).toBe(false);
    });

    it('keeps an option that clashes with another choice available: picking it swaps the choice', async () => {
        const c = await setup();
        c.selectOption('93', '20'); // blue exists only in small
        expect(c.fitsSelection('145', '40')).toBe(true);
        expect(c.fitsSelection('145', '50')).toBe(false);
        expect(c.isAvailable('145', '50')).toBe(true);
    });
});

describe('isMuted', () => {
    it('mutes nothing buyable before a choice, and always an option no variant has', async () => {
        const c = await setup();
        expect(c.isMuted('93', '10')).toBe(false);
        expect(c.isMuted('93', '20')).toBe(false);
        expect(c.isMuted('145', '50')).toBe(false);
        expect(c.isMuted('93', '30')).toBe(true);
    });

    it('mutes an option that cannot combine with the current choice, yet keeps it clickable', async () => {
        const c = await setup();
        c.selectOption('145', '50'); // medium: red only
        expect(c.isMuted('93', '10')).toBe(false);
        expect(c.isMuted('93', '20')).toBe(true);
        expect(c.isAvailable('93', '20')).toBe(true);
    });

    it('mutes a colour whose variant in the chosen size is out of stock', async () => {
        // Red medium (simple 2) is out of stock, red small in stock: the MH01 Black-XS case.
        const c = await setup({
            ...CONFIG,
            canDisplayShowOutOfStockStatus: true,
            salable: {
                '93': { '10': ['1'], '20': ['3'] },
                '145': { '40': ['1', '3'] },
            },
        });
        expect(c.isMuted('93', '10')).toBe(false);
        c.selectOption('145', '40');
        expect(c.isMuted('93', '10')).toBe(false);
        expect(c.isMuted('93', '20')).toBe(false);
        c.selected['145'] = '50'; // as a cart-edit default could seed it
        expect(c.isMuted('93', '10')).toBe(true);
    });

    it('follows the selection back when the clashing choice is cleared', async () => {
        const c = await setup();
        c.selectOption('145', '50');
        expect(c.isMuted('93', '20')).toBe(true);
        c.selectOption('93', '20'); // clears medium
        expect(c.isMuted('93', '20')).toBe(false);
        expect(c.isMuted('145', '50')).toBe(true);
    });
});

describe('selectedLabel', () => {
    it('names the chosen option of an attribute, and nothing before a choice', async () => {
        const c = await setup();
        expect(c.selectedLabel('93')).toBe('');
        c.selectOption('93', '20');
        expect(c.selectedLabel('93')).toBe('Blue');
        expect(c.selectedLabel('145')).toBe('');
        expect(c.selectedLabel('999')).toBe('');
    });
});

describe('selectOption', () => {
    it('selects, and a second click on the same option keeps it selected, as a radio does', async () => {
        const c = await setup();
        c.selectOption('93', '10');
        expect(c.isSelected('93', '10')).toBe(true);
        c.selectOption('93', '10');
        expect(c.selected['93']).toBe('10');
    });

    it('ignores a click on an option no variant has', async () => {
        const c = await setup();
        c.selectOption('93', '30'); // Ghost: no products
        expect(c.selected['93']).toBeFalsy();
    });

    it('takes a clashing option and clears the choice it clashes with', async () => {
        const c = await setup();
        c.selectOption('145', '50'); // medium: red only
        c.selectOption('93', '20'); // blue cannot combine with medium
        expect(c.selected['93']).toBe('20');
        expect(c.selected['145']).toBe('');
    });

    it('never locks a sparse product in: from Red/S the shopper reaches Blue/L', async () => {
        const sparse = {
            ...CONFIG,
            attributes: {
                '93': { id: '93', code: 'color', label: 'Color', options: [
                    { id: '10', label: 'Red', products: ['1'] },
                    { id: '20', label: 'Blue', products: ['2'] },
                ] },
                '145': { id: '145', code: 'size', label: 'Size', options: [
                    { id: '40', label: 'S', products: ['1'] },
                    { id: '60', label: 'L', products: ['2'] },
                ] },
            },
            index: { '1': { '93': '10', '145': '40' }, '2': { '93': '20', '145': '60' } },
            optionPrices: { '1': { finalPrice: { amount: 42 } }, '2': { finalPrice: { amount: 42 } } },
        };
        const c = await setup(sparse);
        c.selectOption('93', '10');
        c.selectOption('145', '40');
        expect(c.isAvailable('93', '20')).toBe(true);
        expect(c.isAvailable('145', '60')).toBe(true);
        c.selectOption('93', '20');
        expect(c.selected).toEqual({ '93': '20', '145': '' });
        c.selectOption('145', '60');
        expect(c.selected).toEqual({ '93': '20', '145': '60' });
        expect(c.simpleId).toBe('2');
    });

    it('clears the needs-selection message', async () => {
        const c = await setup();
        c.needsSelection = true;
        c.selectOption('93', '10');
        expect(c.needsSelection).toBe(false);
    });
});

describe('onChange', () => {
    it('clears another attribute whose selection became impossible', async () => {
        const c = await setup();
        // A select-element flow can produce this state directly (x-model writes
        // the value, then fires onChange): blue while medium is still selected.
        c.selected = { '93': '20', '145': '50' };
        c.onChange('93');
        expect(c.selected['145']).toBe('');
        expect(c.selected['93']).toBe('20');
    });

    it('keeps a combination that exists', async () => {
        const c = await setup();
        c.selected = { '93': '10', '145': '50' };
        c.onChange('93');
        expect(c.selected).toEqual({ '93': '10', '145': '50' });
    });
});

describe('variant resolution', () => {
    it('resolves the simple id once every attribute is chosen', async () => {
        const c = await setup();
        c.selectOption('93', '10');
        expect(c.simpleId).toBeNull();
        c.selectOption('145', '50');
        expect(c.simpleId).toBe('2');
    });

    it('formats the resolved variant price', async () => {
        const c = await setup();
        c.selectOption('93', '10');
        c.selectOption('145', '50');
        expect(c.variantPrice).toBe('$44.50');
    });

    it('shows the cheapest matching variant, "as low as", while the selection is partial', async () => {
        const c = await setup();
        expect(c.variantPrice).toBe('');
        expect(c.isMinimalPrice).toBe(false);
        c.selectOption('145', '50'); // M: only red medium, 44.50
        expect(c.variantPrice).toBe('$44.50');
        expect(c.isMinimalPrice).toBe(false);
        c.selected = { '93': '10', '145': '' }; // red: small 42 or medium 44.50
        expect(c.variantPrice).toBe('$42.00');
        expect(c.isMinimalPrice).toBe(true);
        c.selectOption('145', '50');
        expect(c.variantPrice).toBe('$44.50');
        expect(c.isMinimalPrice).toBe(false);
    });

    it('labels a dropdown option with its price difference from the base price', async () => {
        const c = await setup({ ...CONFIG, prices: { finalPrice: { amount: 42 } } });
        expect(c.optionLabel('145', '40')).toBe('S');
        expect(c.optionLabel('145', '50')).toBe('M (+$2.50)');
        const cheaper = await setup({ ...CONFIG, prices: { finalPrice: { amount: 43 } } });
        expect(cheaper.optionLabel('145', '40')).toBe('S (-$1.00)');
        expect(cheaper.optionLabel('145', '99')).toBe('');
    });

    it('drops "as low as" when every matching variant costs the same', async () => {
        const c = await setup();
        c.selectOption('145', '40'); // S: red small 42, blue small 42
        expect(c.variantPrice).toBe('$42.00');
        expect(c.isMinimalPrice).toBe(false);
        c.selected = { '93': '20', '145': '' }; // blue: only blue small
        expect(c.variantPrice).toBe('$42.00');
        expect(c.isMinimalPrice).toBe(false);
    });

    it('prices a dropdown option against the variants the other choices still allow', async () => {
        const grid = {
            ...CONFIG,
            attributes: {
                '93': { ...CONFIG.attributes['93'], options: [
                    { id: '10', label: 'Red', products: ['1', '2'] },
                    { id: '20', label: 'Blue', products: ['3', '4'] },
                ] },
                '145': { ...CONFIG.attributes['145'], options: [
                    { id: '40', label: 'S', products: ['1', '3'] },
                    { id: '50', label: 'M', products: ['2', '4'] },
                ] },
            },
            index: {
                '1': { '93': '10', '145': '40' },
                '2': { '93': '10', '145': '50' },
                '3': { '93': '20', '145': '40' },
                '4': { '93': '20', '145': '50' },
            },
            optionPrices: {
                '1': { finalPrice: { amount: 40 } },
                '2': { finalPrice: { amount: 45 } },
                '3': { finalPrice: { amount: 50 } },
                '4': { finalPrice: { amount: 52 } },
            },
            prices: { finalPrice: { amount: 40 } },
        };
        const c = await setup(grid);
        expect(c.optionLabel('145', '50')).toBe('M (+$5.00)');
        c.selectOption('93', '20'); // blue: small 50, medium 52
        expect(c.optionLabel('145', '40')).toBe('S');
        expect(c.optionLabel('145', '50')).toBe('M (+$2.00)');
        expect(c.optionLabel('93', '10')).toBe('Red');
        c.selected = { '93': '', '145': '50' }; // medium: red 45, blue 52
        expect(c.optionLabel('93', '10')).toBe('Red');
        expect(c.optionLabel('93', '20')).toBe('Blue (+$7.00)');
    });

    it('surfaces the low-stock message only for a low-stock variant', async () => {
        const c = await setup();
        c.selected = { '93': '20', '145': '40' };
        expect(c.stockMessage).toBe('Only 2 left');
        c.selected = { '93': '10', '145': '40' };
        expect(c.stockMessage).toBe('');
    });
});

describe('validateSubmit', () => {
    it('blocks submit while the selection is partial', async () => {
        const c = await setup();
        c.selectOption('93', '10');
        const event = new Event('submit', { cancelable: true });
        vi.spyOn(event, 'preventDefault');
        c.validateSubmit(event);
        expect(event.preventDefault).toHaveBeenCalled();
        expect(c.needsSelection).toBe(true);
    });

    it('lets a full selection through', async () => {
        const c = await setup();
        c.selected = { '93': '10', '145': '40' };
        const event = new Event('submit', { cancelable: true });
        vi.spyOn(event, 'preventDefault');
        c.validateSubmit(event);
        expect(event.preventDefault).not.toHaveBeenCalled();
    });
});

describe('images (PDP island, inline map)', () => {
    const variantEvents = () => dispatched.filter((d) => d.event.startsWith('nft-variant-images'));

    /** Red S and Red M share one image set, as a colour's sizes do in the Luma sample data. */
    const RED_SHARED = {
        ...CONFIG,
        images: { ...CONFIG.images, '2': CONFIG.images['1'] },
    };

    it('publishes the resolved variant image set to the gallery, main image first', async () => {
        const c = await setup();
        c.selectOption('93', '10');
        c.selectOption('145', '40'); // simple 1, which has images
        const last = variantEvents().pop();
        expect(last?.event).toBe('nft-variant-images');
        expect(last?.detail).toEqual({
            images: [
                { main: '/v1-main.jpg', full: '/v1-main.jpg', thumb: '/v1-thumb.jpg', caption: 'Red S', media_type: 'image' },
                { main: '/v1-thumb.jpg', full: '/v1-thumb.jpg', thumb: '/v1-thumb.jpg', caption: 'Red S extra', media_type: 'image' },
            ],
            strategy: 'replace',
        });
    });

    it('reads a focus token off a variant caption and keeps it out of the caption', async () => {
        const c = await setup({
            ...CONFIG,
            images: {
                '1': [
                    { img: '/a.jpg', thumb: '/a-t.jpg', caption: 'focus:80,30 Side', position: '1' },
                    { img: '/b.jpg', thumb: '/b-t.jpg', caption: 'focus:120,30 Out of range', position: '2' },
                    { img: '/c.jpg', thumb: '/c-t.jpg', caption: 'focus:oops Broken', position: '3' },
                    { img: '/d.jpg', thumb: '/d-t.jpg', caption: 'Plain', position: '4' },
                ],
            },
        });
        c.selectOption('93', '10');
        c.selectOption('145', '40');
        const images = (variantEvents().pop()?.detail as { images: { caption: string; focus?: string }[] }).images;
        expect(images.map((i) => [i.caption, i.focus])).toEqual([
            ['Side', '80% 30%'],
            ['Out of range', undefined],
            ['Broken', undefined],
            ['Plain', undefined],
        ]);
    });

    it('maps the full-size URL, position order and video fields', async () => {
        const c = await setup({
            ...CONFIG,
            images: {
                '1': [
                    { img: '/b.jpg', full: '/b-full.jpg', thumb: '/b-t.jpg', caption: 'B', position: '3' },
                    { img: '/v.jpg', full: '/v-full.jpg', thumb: '/v-t.jpg', caption: null, position: '2', type: 'external-video', videoUrl: 'https://www.youtube.com/watch?v=abc_12' },
                    { img: '/a.jpg', full: '/a-full.jpg', thumb: '/a-t.jpg', caption: 'A', position: '1' },
                    { img: '/m.jpg', full: '/m-full.jpg', thumb: '/m-t.jpg', caption: 'Vimeo', position: '4', type: 'external-video', videoUrl: 'https://vimeo.com/76979871' },
                ],
            },
        });
        c.selectOption('93', '10');
        c.selectOption('145', '40');
        const images = (variantEvents().pop()?.detail as { images: Record<string, string>[] }).images;
        expect(images.map((i) => i.main)).toEqual(['/a.jpg', '/v.jpg', '/b.jpg', '/m.jpg']);
        expect(images[0].full).toBe('/a-full.jpg');
        expect(images[1]).toEqual({
            main: '/v.jpg',
            full: '/v-full.jpg',
            thumb: '/v-t.jpg',
            caption: '',
            media_type: 'external-video',
            video_url: 'https://www.youtube-nocookie.com/embed/abc_12',
            provider: 'youtube',
        });
        expect(images[3].video_url).toBe('https://player.vimeo.com/video/76979871');
        expect(images[3].provider).toBe('vimeo');
    });

    it('passes the gallery switch strategy from view.xml along', async () => {
        const c = await setup({ ...CONFIG, galleryStrategy: 'prepend' });
        c.selectOption('93', '10');
        c.selectOption('145', '40');
        expect((variantEvents().pop()?.detail as { strategy: string }).strategy).toBe('prepend');
    });

    it('swaps on a colour alone when every matching variant shares its images', async () => {
        const c = await setup(RED_SHARED);
        c.selectOption('93', '10'); // Red: simples 1 and 2, one image set
        const last = variantEvents().pop();
        expect(last?.event).toBe('nft-variant-images');
        expect((last?.detail as { images: { main: string }[] }).images[0].main).toBe('/v1-main.jpg');
    });

    it('takes the first variant with images when the others have none, as Magento does', async () => {
        const c = await setup();
        c.selectOption('93', '10'); // simple 1 has images, simple 2 none
        const last = variantEvents().pop();
        expect((last?.detail as { images: { main: string }[] }).images[0].main).toBe('/v1-main.jpg');
    });

    it('holds the parent images on a partial choice whose variants differ', async () => {
        const c = await setup({
            ...CONFIG,
            images: { ...CONFIG.images, '3': [{ img: '/v3-main.jpg', thumb: '/v3-thumb.jpg' }] },
        });
        c.selectOption('145', '40'); // S: Red S and Blue S look different
        expect(variantEvents()).toEqual([]);
    });

    it('sends nothing again while the image set stays the same', async () => {
        const c = await setup(RED_SHARED);
        c.selectOption('93', '10');
        c.selectOption('145', '40');
        c.selectOption('145', '50');
        expect(variantEvents()).toHaveLength(1);
    });

    it('resets the gallery when a cleared choice leaves no variant images', async () => {
        const c = await setup(RED_SHARED);
        c.selectOption('93', '10');
        c.selected['93'] = ''; // the dropdown's empty choice
        c.onChange('93');
        expect(variantEvents().map((d) => d.event)).toEqual(['nft-variant-images', 'nft-variant-images-reset']);
    });

    it('resets the gallery when the new choice has no images of its own', async () => {
        const c = await setup();
        c.selectOption('93', '10');
        c.selectOption('145', '40');
        c.selectOption('93', '20'); // Blue S, no images entry
        expect(variantEvents().pop()?.event).toBe('nft-variant-images-reset');
    });

    it('sends no reset before anything was swapped', async () => {
        const c = await setup();
        c.selectOption('93', '20');
        expect(variantEvents()).toEqual([]);
    });

    it('swaps the card image on a partial match, preferring the main image', async () => {
        const c = await setup(CONFIG, { 'data-default-image': '/default.jpg' });
        c.selectOption('93', '10'); // matches simples 1 and 2; 1 carries images
        expect(c.cardImage).toBe('/v1-main.jpg');
        c.selectOption('93', '10'); // a re-click keeps the selection and its image
        expect(c.cardImage).toBe('/v1-main.jpg');
    });

    it('keeps the default image when the matched variant has no images', async () => {
        const c = await setup(CONFIG, { 'data-default-image': '/default.jpg' });
        c.selectOption('93', '20'); // simple 3, no images entry
        expect(c.cardImage).toBe('/default.jpg');
    });

    it('does not fetch when the island already carries images', async () => {
        const c = await setup();
        c.selectOption('93', '10');
        expect(calls).toHaveLength(0);
    });
});

describe('images (listing card, deferred map)', () => {
    const deferred = { ...CONFIG, images: undefined };

    it('fetches the media callback on the first swatch touch and applies it', async () => {
        const c = await setup(deferred, { 'data-default-image': '/default.jpg' });
        c.selectOption('93', '10');
        expect(calls).toHaveLength(1);
        expect(calls[0].url).toBe('https://example.test/nft/product/media?id=5');
        expect(c.cardImage).toBe('/default.jpg');

        calls[0].resolve({ images: { '1': [{ img: '/late-main.jpg', isMain: true }] } });
        await settle();
        expect(c.cardImage).toBe('/late-main.jpg');
    });

    it('never swaps the product page gallery from a tile (related products, upsells)', async () => {
        const c = await setup(CONFIG, { 'data-default-image': '/default.jpg' });
        c.selectOption('93', '10');
        c.selectOption('145', '40');
        expect(c.cardImage).toBe('/v1-main.jpg');
        expect(dispatched.filter((d) => d.event.startsWith('nft-variant-images'))).toEqual([]);
    });

    it('shares one request across swatch clicks', async () => {
        const c = await setup(deferred);
        c.selectOption('93', '10');
        c.selectOption('145', '40');
        expect(calls).toHaveLength(1);
        calls[0].resolve({ images: {} });
        await settle();
    });

    it('keeps the default image and stops retrying after a failed fetch', async () => {
        const c = await setup(deferred, { 'data-default-image': '/default.jpg' });
        c.selectOption('93', '10');
        calls[0].reject(new TypeError('network down'));
        await settle();
        expect(c.cardImage).toBe('/default.jpg');

        c.selectOption('93', '10');
        c.selectOption('93', '10');
        expect(calls).toHaveLength(1);
    });

    it('treats a body without an images key as an empty map', async () => {
        const c = await setup(deferred, { 'data-default-image': '/default.jpg' });
        c.selectOption('93', '10');
        calls[0].resolve({});
        await settle();
        expect(c.cardImage).toBe('/default.jpg');
        expect(c.imagesReady).toBe(true);
    });
});

describe('out-of-stock variants shown (Display Out of Stock Products on)', () => {
    // Simple 2 (red medium) is out of stock: listed in options, absent from salable.
    const shown = {
        ...CONFIG,
        canDisplayShowOutOfStockStatus: true,
        salable: {
            '93': { '10': ['1'], '20': ['3'] },
            '145': { '40': ['1', '3'] },
        },
    };

    it('refuses an option whose only variants are out of stock', async () => {
        const c = await setup(shown);
        expect(c.isAvailable('145', '50')).toBe(false);
        c.selectOption('145', '50');
        expect(c.selected['145']).toBe('');
    });

    it('narrows the other attribute to buyable combinations', async () => {
        const c = await setup(shown);
        c.selectOption('93', '10');
        expect(c.fitsSelection('145', '40')).toBe(true);
        expect(c.fitsSelection('145', '50')).toBe(false);
        expect(c.isAvailable('145', '50')).toBe(false);
    });

    it('ignores salable when the store hides out-of-stock variants', async () => {
        const c = await setup({ ...shown, canDisplayShowOutOfStockStatus: false });
        expect(c.isAvailable('145', '50')).toBe(true);
    });
});

describe('preselect from the URL', () => {
    it('reads attribute codes from the query string', async () => {
        window.history.replaceState(null, '', '/p.html?color=10&size=50');
        const c = await setup();
        expect(c.selected).toEqual({ '93': '10', '145': '50' });
        expect(c.simpleId).toBe('2');
    });

    it('reads attribute ids from the hash, which wins over the query', async () => {
        window.history.replaceState(null, '', '/p.html?color=20#93=10&145=40');
        const c = await setup();
        expect(c.selected).toEqual({ '93': '10', '145': '40' });
    });

    it('publishes the preselected variant images', async () => {
        window.history.replaceState(null, '', '/p.html#color=10&size=40');
        await setup();
        const last = dispatched.filter((d) => d.event === 'nft-variant-images').pop();
        expect((last?.detail as { images: unknown[] }).images).toHaveLength(2);
    });

    it('skips an impossible option and unknown keys', async () => {
        window.history.replaceState(null, '', '/p.html?color=30&size=40&utm_source=x');
        const c = await setup();
        expect(c.selected).toEqual({ '93': '', '145': '40' });
    });

    it('leaves a cart line being edited as it was', async () => {
        window.history.replaceState(null, '', '/p.html?color=20');
        const c = await setup({ ...CONFIG, defaultValues: { '93': '10', '145': '50' } });
        expect(c.selected).toEqual({ '93': '10', '145': '50' });
    });

    describe('on a listing card, where the query is the layered navigation filter', () => {
        const card = { 'data-default-image': '/filtered.jpg', 'data-product-url': '/tee.html' };
        const listing = { ...CONFIG, images: undefined };

        it('preselects the filtered colour and carries it into the tile link', async () => {
            window.history.replaceState(null, '', '/category.html?color=10&p=2');
            const c = await setup(listing, card);
            expect(c.selected).toEqual({ '93': '10', '145': '' });
            expect(c.productLink).toBe('/tee.html?color=10');
        });

        it('keeps the image core painted for the filter and fetches nothing', async () => {
            window.history.replaceState(null, '', '/category.html?color=10');
            const c = await setup(listing, card);
            expect(c.cardImage).toBe('/filtered.jpg');
            expect(calls).toHaveLength(0);
        });

        it('fetches the images on the first swatch touch as before', async () => {
            window.history.replaceState(null, '', '/category.html?color=10');
            const c = await setup(listing, card);
            c.selectOption('145', '40');
            expect(calls).toHaveLength(1);
        });

        it('ignores the hash and an option the product does not offer', async () => {
            window.history.replaceState(null, '', '/category.html?color=30#size=40');
            const c = await setup(listing, card);
            expect(c.selected).toEqual({ '93': '', '145': '' });
        });
    });
});

describe('variant old price', () => {
    const special = {
        ...CONFIG,
        optionPrices: {
            '1': { finalPrice: { amount: 42 }, oldPrice: { amount: 42 } },
            '2': { finalPrice: { amount: 44.5 }, oldPrice: { amount: 1250 } },
        },
    };

    it('formats the regular price of a variant on special', async () => {
        const c = await setup(special);
        c.selected = { '93': '10', '145': '50' };
        expect(c.variantOldPrice).toBe('$1,250.00');
    });

    it('is empty when the variant is not discounted', async () => {
        const c = await setup(special);
        c.selected = { '93': '10', '145': '40' };
        expect(c.variantOldPrice).toBe('');
    });

    it('is empty while the selection is partial', async () => {
        const c = await setup(special);
        c.selected = { '93': '10', '145': '' };
        expect(c.variantOldPrice).toBe('');
    });

    // Core prices each custom option twice: on the special price (finalPrice) and on the
    // regular price (oldPrice). Luma adds the first to the live price and the second to the
    // struck-through one. nftCustomOptions announces both in its nft-options-price event.
    const onSpecial = {
        ...CONFIG,
        optionPrices: { '2': { finalPrice: { amount: 80 }, oldPrice: { amount: 100 } } },
    };
    const announce = (c: any, delta: number, oldDelta: number) =>
        c.$el.dispatchEvent(new CustomEvent('nft-options-price', { detail: { delta, oldDelta } }));

    it('adds a percent option at the regular rate to the struck price, as Luma does', async () => {
        const c = await setup(onSpecial);
        c.selected = { '93': '10', '145': '50' };
        announce(c, 8, 10); // 10% of the special 80, and of the regular 100
        expect(c.variantPrice).toBe('$88.00');
        expect(c.variantOldPrice).toBe('$110.00');
    });

    it('adds a fixed option to both prices alike', async () => {
        const c = await setup(onSpecial);
        c.selected = { '93': '10', '145': '50' };
        announce(c, 5, 5);
        expect(c.variantPrice).toBe('$85.00');
        expect(c.variantOldPrice).toBe('$105.00');
    });
});

// Swatches are native radios: the browser owns focus, arrows and the disabled skip, and each
// radio's @change calls selectOption. These pin what is still the component's job.
describe('swatch radio change (selectOption)', () => {
    it('ignores an unavailable option, which the template renders disabled', async () => {
        const c = await setup();
        c.selectOption('93', '30'); // Ghost: no products
        expect(c.selected['93']).toBeFalsy();
    });

    it('takes a swatch that only clashes with another choice and clears that choice', async () => {
        const c = await setup();
        c.selectOption('145', '50'); // M: only red exists, so blue clashes
        expect(c.isMuted('93', '20')).toBe(true);
        expect(c.isAvailable('93', '20')).toBe(true);
        c.selectOption('93', '20');
        expect(c.selected['93']).toBe('20');
        expect(c.selected['145']).toBe('');
    });

    it('clears the pick-an-option notice once a swatch is chosen', async () => {
        const c = await setup();
        c.needsSelection = true;
        c.selectOption('93', '10');
        expect(c.needsSelection).toBe(false);
    });
});

describe('nft-configurable-selection-changed', () => {
    const announced = () => dispatched
        .filter((d) => d.event === 'nft-configurable-selection-changed')
        .map((d) => d.detail);

    it('announces each choice, with the child only once the selection is complete', async () => {
        const c = await setup();
        c.selectOption('93', '10');
        c.selectOption('145', '50');
        expect(announced()).toEqual([
            { productId: '5', attributeId: '93', selected: { '93': '10', '145': '' }, childProductId: null },
            { productId: '5', attributeId: '145', selected: { '93': '10', '145': '50' }, childProductId: '2' },
        ]);
    });

    it('announces a cleared dropdown', async () => {
        const c = await setup();
        c.selectOption('93', '10');
        c.selectOption('145', '40');
        c.selected['145'] = '';
        c.onChange('145');
        expect(announced().pop()).toEqual({
            productId: '5', attributeId: '145', selected: { '93': '10', '145': '' }, childProductId: null,
        });
    });

    it('reports the choices a change cleared on another attribute', async () => {
        const c = await setup();
        c.selectOption('93', '10');
        c.selectOption('145', '50');
        c.selectOption('93', '20'); // blue medium does not exist, so the size is cleared
        expect(announced().pop()).toEqual({
            productId: '5', attributeId: '93', selected: { '93': '20', '145': '' }, childProductId: null,
        });
    });

    it('stays quiet on a re-click and on a cart line seeded for editing', async () => {
        const c = await setup({ ...CONFIG, defaultValues: { '93': '10', '145': '50' } });
        expect(announced()).toEqual([]);
        c.selectOption('93', '10');
        expect(announced()).toEqual([]);
    });

    it('announces a URL preselect with no changed attribute', async () => {
        window.history.replaceState(null, '', '/p.html?color=20&size=40');
        await setup();
        expect(announced()).toEqual([
            { productId: '5', attributeId: null, selected: { '93': '20', '145': '40' }, childProductId: '3' },
        ]);
    });
});
