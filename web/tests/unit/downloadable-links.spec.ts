/**
 * Downloadable links PDP component: the running total over the checked
 * links[] boxes, select-all skipping disabled links, and the formatted total
 * that only overrides the server price when links are purchased separately.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import downloadableLinks from '../../ts/components/downloadable-links';

const CONFIG = {
    basePrice: 10,
    links: { '1': 5, '2': 2.5 },
    priceFormat: { requiredPrecision: 2, decimalSymbol: '.', groupSymbol: ',' },
    currencyFormat: '$%s',
};

function make(linksHtml: string, config: Record<string, unknown> = CONFIG) {
    const root = document.createElement('form');
    root.innerHTML =
        `<script type="application/json">${JSON.stringify(config)}</script>` + linksHtml;
    document.body.append(root);
    const component = downloadableLinks() as any;
    component.$el = root;
    component.$root = root;
    component.$nextTick = (cb?: () => void) => {
        cb?.();
        return Promise.resolve();
    };
    component.init();
    return component;
}

const box = (value: string) => document.querySelector<HTMLInputElement>(`input[value="${value}"]`)!;

beforeEach(() => {
    document.body.innerHTML = '';
});

describe('separately purchased links', () => {
    it('starts at the base price plus the pre-checked links', () => {
        const c = make(`
            <input type="checkbox" name="links[]" value="1" checked>
            <input type="checkbox" name="links[]" value="2">`);
        expect(c.separate).toBe(true);
        expect(c.total).toBe(15);
    });

    it('recomputes on a change event within the component', () => {
        const c = make(`
            <input type="checkbox" name="links[]" value="1">
            <input type="checkbox" name="links[]" value="2">`);
        expect(c.total).toBe(10);
        box('2').checked = true;
        box('2').dispatchEvent(new Event('change', { bubbles: true }));
        expect(c.total).toBe(12.5);
    });

    it('ignores a checked link the price map does not know', () => {
        const c = make('<input type="checkbox" name="links[]" value="99" checked>');
        expect(c.total).toBe(10);
    });

    it('formats the total with the currency pattern', () => {
        const c = make('<input type="checkbox" name="links[]" value="2" checked>');
        expect(c.formattedTotal).toBe('$12.50');
    });

    it('survives a missing island', () => {
        const root = document.createElement('form');
        document.body.append(root);
        const c = downloadableLinks() as any;
        c.$el = root;
        c.$root = root;
        c.$nextTick = (cb?: () => void) => {
            cb?.();
            return Promise.resolve();
        };
        c.init();
        expect(c.total).toBe(0);
        expect(c.separate).toBe(false);
    });
});

describe('selectAll', () => {
    it('checks every enabled link and recomputes', () => {
        const c = make(`
            <input type="checkbox" name="links[]" value="1">
            <input type="checkbox" name="links[]" value="2" disabled>`);
        c.selectAll(true);
        expect(box('1').checked).toBe(true);
        expect(box('2').checked).toBe(false);
        expect(c.total).toBe(15);
    });

    it('unchecks everything and falls back to the base price', () => {
        const c = make(`
            <input type="checkbox" name="links[]" value="1" checked>
            <input type="checkbox" name="links[]" value="2" checked>`);
        c.selectAll(false);
        expect(c.total).toBe(10);
    });

    it('handles a change Event from a select-all checkbox', () => {
        const c = make('<input type="checkbox" name="links[]" value="1">');
        const ev = { target: { checked: true } } as unknown as Event;
        c.selectAll(ev);
        expect(box('1').checked).toBe(true);
        expect(c.total).toBe(15);
    });

    it('reads checked state from this.$event when called without arguments', () => {
        const c = make('<input type="checkbox" name="links[]" value="1">');
        c.$event = { target: { checked: true } };
        c.selectAll();
        expect(box('1').checked).toBe(true);
        expect(c.total).toBe(15);
    });
});

describe('links sold together', () => {
    it('shows no client total when no link is purchased separately', () => {
        const c = make('');
        expect(c.separate).toBe(false);
        expect(c.formattedTotal).toBe('');
    });
});

/** The links fieldset as links.phtml renders it when the links are sold separately. */
function picker(boxes: string, required = true, selectAll = false): string {
    return `<fieldset data-download-links${required ? ' data-required' : ''} tabindex="-1">`
        + (selectAll ? '<input type="checkbox" data-select-all>' : '')
        + boxes + '</fieldset><button type="submit">Add</button>';
}
const link = (value: string, title: string, checked = false) =>
    `<input type="checkbox" name="links[]" value="${value}" data-link-title="${title}"${checked ? ' checked' : ''}>`;

describe('the required-link check', () => {
    it('refuses a submit with no link chosen and moves focus to the first link', () => {
        const c = make(picker(link('1', 'One') + link('2', 'Two')));
        const event = new Event('submit', { cancelable: true });
        c.validateSubmit(event);
        expect(event.defaultPrevented).toBe(true);
        // The summary already says what is missing; the generic line under the options would repeat it.
        expect(c.needsSelection).toBe(false);
        expect(document.activeElement).toBe(box('1'));
    });

    it('lets a submit through once a link is chosen', () => {
        const c = make(picker(link('1', 'One', true)));
        const event = new Event('submit', { cancelable: true });
        c.validateSubmit(event);
        expect(event.defaultPrevented).toBe(false);
    });

    it('clears the summary line as soon as a link is ticked', () => {
        const c = make(picker(link('1', 'One')));
        c.validateSubmit(new Event('submit', { cancelable: true }));
        box('1').checked = true;
        box('1').dispatchEvent(new Event('change', { bubbles: true }));
        expect(c.requiredLeft).toBe(0);
    });

    it('lets Add to Wishlist save a product with no link chosen (formnovalidate)', () => {
        const c = make(picker(link('1', 'One')));
        const wishlist = document.createElement('button');
        wishlist.setAttribute('formnovalidate', '');
        const event = new SubmitEvent('submit', { cancelable: true, submitter: wishlist });
        c.validateSubmit(event);
        expect(event.defaultPrevented).toBe(false);
    });

    it('asks nothing of links that are not required', () => {
        const c = make(picker(link('1', 'One'), false));
        const event = new Event('submit', { cancelable: true });
        c.validateSubmit(event);
        expect(event.defaultPrevented).toBe(false);
        expect(c.requiredLeft).toBe(0);
    });

    it('asks nothing when the links are sold together', () => {
        const c = make('');
        const event = new Event('submit', { cancelable: true });
        c.validateSubmit(event);
        expect(event.defaultPrevented).toBe(false);
    });

    it('marks add to cart unavailable until a required link is chosen', () => {
        make(picker(link('1', 'One')));
        const button = document.querySelector('button[type="submit"]')!;
        expect(button.getAttribute('aria-disabled')).toBe('true');
        box('1').checked = true;
        box('1').dispatchEvent(new Event('change', { bubbles: true }));
        expect(button.getAttribute('aria-disabled')).toBe('false');
    });
});

describe('the summary', () => {
    it('lists each chosen link with its price', () => {
        const c = make(picker(link('1', 'One', true) + link('2', 'Two') ));
        expect(c.lines).toEqual([{ key: '1', label: 'One', amount: '$5.00' }]);
        box('2').checked = true;
        box('2').dispatchEvent(new Event('change', { bubbles: true }));
        expect(c.lines.map((l: { label: string }) => l.label)).toEqual(['One', 'Two']);
    });

    it('says a link is still to choose', () => {
        const c = make(picker(link('1', 'One')));
        expect(c.requiredLeft).toBe(1);
        expect(c.requiredLeftLabel).toBe('Choose at least one link');
        c.config.i18n = { chooseLink: 'Kies een link' };
        expect(c.requiredLeftLabel).toBe('Kies een link');
    });
});

describe('select all follows the links', () => {
    const all = () => document.querySelector<HTMLInputElement>('[data-select-all]')!;

    it('ticks itself when every link is ticked by hand', () => {
        make(picker(link('1', 'One') + link('2', 'Two'), true, true));
        box('1').checked = true;
        box('2').checked = true;
        box('2').dispatchEvent(new Event('change', { bubbles: true }));
        expect(all().checked).toBe(true);
        expect(all().indeterminate).toBe(false);
    });

    it('shows mixed when only some links are ticked, and clears when none are', () => {
        make(picker(link('1', 'One', true) + link('2', 'Two'), true, true));
        expect(all().checked).toBe(false);
        expect(all().indeterminate).toBe(true);
        box('1').checked = false;
        box('1').dispatchEvent(new Event('change', { bubbles: true }));
        expect(all().indeterminate).toBe(false);
        expect(all().checked).toBe(false);
    });
});
