/**
 * Custom options live price: the surcharge sums what is filled in, and an
 * upload kept while editing a cart line is still charged, as core charges it.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import customOptions from '../../ts/components/custom-options';

const CONFIG = {
    basePrice: 50,
    prices: { '7': 4, '8': { '81': 2, '82': 3 } },
    priceFormat: { requiredPrecision: 2, decimalSymbol: '.', groupSymbol: ',' },
    currencyFormat: '$%s',
};

/** File option 7 as options.phtml renders it on the cart configure page, plus select 8. */
const KEPT_FILE = `
    <input type="radio" name="options_7_file_action" value="save_old" checked>
    <input type="radio" name="options_7_file_action" value="save_new">
    <input type="file" name="options_7_file">
    <select name="options[8]"><option value=""></option><option value="81">A</option><option value="82">B</option></select>`;

function make(html: string) {
    const root = document.createElement('form');
    root.innerHTML = `<script type="application/json">${JSON.stringify(CONFIG)}</script>` + html;
    document.body.append(root);
    const component = customOptions() as any;
    component.$el = root;
    component.$root = root;
    component.$dispatch = () => undefined;
    component.$nextTick = (cb?: () => void) => {
        cb?.();
        return Promise.resolve();
    };
    component.init();
    return component;
}

const radio = (value: string) => document.querySelector<HTMLInputElement>(`input[value="${value}"]`)!;

beforeEach(() => {
    document.body.innerHTML = '';
});

describe('uploaded file kept from the cart line', () => {
    it('charges the kept file', () => {
        const c = make(KEPT_FILE);
        expect(c.delta).toBe(4);
        expect(c.formattedTotal).toBe('$54.00');
    });

    it('drops the charge when the shopper switches to a new upload and picks none', () => {
        const c = make(KEPT_FILE);
        radio('save_new').checked = true;
        radio('save_new').dispatchEvent(new Event('change', { bubbles: true }));
        expect(c.delta).toBe(0);
    });

    it('adds a chosen value on top', () => {
        const c = make(KEPT_FILE);
        const select = document.querySelector<HTMLSelectElement>('select')!;
        select.value = '82';
        select.dispatchEvent(new Event('change', { bubbles: true }));
        expect(c.delta).toBe(7);
    });
});

describe('the regular-price surcharge, for a struck-through price', () => {
    it('announces the regular-based amounts beside the special-based ones', () => {
        const root = document.createElement('form');
        const config = { ...CONFIG, prices: { '4': 8, '5': 3 }, oldPrices: { '4': 10, '5': 3 } };
        root.innerHTML = `<script type="application/json">${JSON.stringify(config)}</script>`
            + '<input name="options[4]" value="Engrave me"><input name="options[5]" value="">';
        document.body.append(root);
        const events: unknown[] = [];
        const c = customOptions() as any;
        c.$el = root;
        c.$root = root;
        c.$dispatch = (_name: string, detail: unknown) => events.push(detail);
        c.$nextTick = (cb?: () => void) => {
            cb?.();
            return Promise.resolve();
        };
        c.init();
        expect(events.pop()).toEqual({ delta: 8, oldDelta: 10 });
    });

    it('falls back to the special-based amounts when no regular ones are given', () => {
        const events: unknown[] = [];
        const c = make(KEPT_FILE);
        c.$dispatch = (_name: string, detail: unknown) => events.push(detail);
        c.recompute();
        expect(events.pop()).toEqual({ delta: 4, oldDelta: 4 });
    });
});

describe('first upload', () => {
    it('charges nothing until a file is chosen', () => {
        const c = make(`
            <input type="hidden" name="options_7_file_action" value="save_new">
            <input type="file" name="options_7_file">`);
        expect(c.delta).toBe(0);
    });
});
