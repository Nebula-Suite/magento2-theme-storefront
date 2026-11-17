/**
 * nftBundleOptions over the picture-card markup (option/cards.phtml).
 *
 * T-11 regression kept: every chosen selection of a multi-choice option counts toward the total,
 * not only the first. Added with the configurator: the required count, the qty field that follows
 * the chosen selection, the refused submit, and the add-to-cart button's aria-disabled state.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import bundleOptions from '../../ts/components/bundle-options';

const selections = {
    '10': { price: 10, defaultQty: 1, canChangeQty: true, name: 'Ten' },
    '20': { price: 20, defaultQty: 1, canChangeQty: false, name: 'Twenty' },
    '30': { price: 30, defaultQty: 2, canChangeQty: false, name: 'Thirty' },
};
const priceConfig = { priceFormat: { requiredPrecision: 2, decimalSymbol: '.', groupSymbol: ',' }, currencyFormat: '$%s' };

/** One option fieldset as cards.phtml renders it. */
function option(id: number, kind: 'single' | 'multi', required: boolean, cards: string, qty = ''): string {
    return `<fieldset data-bundle-option="${id}" data-kind="${kind}"${required ? ' data-required' : ''} tabindex="-1">${cards}${qty}</fieldset>`;
}
function radio(oid: number, sid: string, checked = false, disabled = false): string {
    return `<input type="radio" name="bundle_option[${oid}]" value="${sid}" data-selection="${sid}"${checked ? ' checked' : ''}${disabled ? ' disabled' : ''}>`;
}
function box(oid: number, sid: string, checked = false): string {
    return `<input type="checkbox" name="bundle_option[${oid}][]" value="${sid}" data-selection="${sid}"${checked ? ' checked' : ''}>`;
}
function fixedChoice(oid: number, sid: string): string {
    return `<input type="hidden" name="bundle_option[${oid}]" value="${sid}"><input type="radio" checked disabled data-selection="${sid}" data-fixed-choice>`;
}
function qtyField(oid: number, value: string): string {
    return `<div data-bundle-qty><input type="number" name="bundle_option_qty[${oid}]" value="${value}"></div>`;
}

/** The component on a PDP info column: the JSON island, then the add-to-cart form. */
function mount(optionsHtml: string, config: Record<string, unknown> = {}, island = true) {
    const root = document.createElement('div');
    const full = { basePrice: 0, selections, ...priceConfig, ...config };
    root.innerHTML = (island ? `<script type="application/json">${JSON.stringify(full)}</script>` : '')
        + `<form action="/checkout/cart/add/product/1/">${optionsHtml}<button type="submit">Add</button></form>`;
    document.body.append(root);
    const component = bundleOptions() as any;
    component.$el = root;
    component.$root = root;
    component.$nextTick = (cb?: () => void) => {
        cb?.();
        return Promise.resolve();
    };
    component.init();
    return component;
}
const input = (sid: string) => document.querySelector<HTMLInputElement>(`[data-selection="${sid}"]`)!;
const submitButton = () => document.querySelector('button[type="submit"]')!;

beforeEach(() => {
    document.body.innerHTML = '';
});

describe('init', () => {
    it('seeds from the island and recomputes on a card change and on qty input', () => {
        const c = mount(option(1, 'single', true, radio(1, '10'), qtyField(1, '1')), { basePrice: 5 });
        expect(c.total).toBe(5);

        input('10').checked = true;
        input('10').dispatchEvent(new Event('change', { bubbles: true }));
        expect(c.total).toBe(15);

        const qty = document.querySelector<HTMLInputElement>('[name="bundle_option_qty[1]"]')!;
        qty.value = '3';
        qty.dispatchEvent(new Event('input', { bubbles: true }));
        expect(c.total).toBe(5 + 10 * 3);
    });

    it('tolerates a missing island', () => {
        const c = mount('', {}, false);
        expect(c.total).toBe(0);
        expect(c.formattedTotal).toBe('');
    });
});

describe('the running total', () => {
    it('sums every chosen card of a multi-choice option (T-11)', () => {
        const c = mount(option(1, 'multi', false, box(1, '10', true) + box(1, '20', true) + box(1, '30')), { basePrice: 5 });
        expect(c.total).toBe(5 + 10 + 20);
        expect(c.touched).toBe(true);
    });

    it('multiplies a multi-choice selection by its fixed qty', () => {
        const c = mount(option(1, 'multi', false, box(1, '30', true)));
        expect(c.total).toBe(30 * 2);
    });

    it('falls back to the default qty on a zero or unparsable qty field', () => {
        const c = mount(option(1, 'single', true, radio(1, '10', true), qtyField(1, '0')));
        expect(c.total).toBe(10);
        document.querySelector<HTMLInputElement>('[name="bundle_option_qty[1]"]')!.value = 'soon';
        c.recompute();
        expect(c.total).toBe(10);
    });

    it('counts the fixed card of a one-selection option', () => {
        const c = mount(option(1, 'single', true, fixedChoice(1, '20')), { basePrice: 1 });
        expect(c.total).toBe(21);
        expect(c.requiredLeft).toBe(0);
    });

    it('ignores a disabled (out of stock) card and a selection the map does not know', () => {
        const c = mount(option(1, 'single', false, radio(1, '20', true, true)) + option(2, 'multi', false, box(2, '99', true)), { basePrice: 5 });
        expect(c.total).toBe(5);
        expect(c.touched).toBe(false);
    });

    it('shows nothing until something is chosen, then the formatted total with its lines', () => {
        const c = mount(option(1, 'multi', false, box(1, '10') + box(1, '20')), { basePrice: 5 });
        expect(c.formattedTotal).toBe('');
        input('20').checked = true;
        c.recompute();
        expect(c.formattedTotal).toBe('$25.00');
        expect(c.lines).toEqual([{ key: '1-20', label: '1 × Twenty', amount: '$20.00' }]);
    });

    it('says "Included" for a piece a fixed-price bundle adds at no cost, as its card does', () => {
        const withFree = { ...selections, '40': { price: 0, defaultQty: 1, canChangeQty: false, name: 'Free' } };
        const cards = option(1, 'multi', false, box(1, '40', true) + box(1, '10', true));
        const fixed = mount(cards, { isFixedPrice: true, selections: withFree, i18n: { included: 'Inbegrepen' } });
        expect(fixed.lines.map((l: { amount: string }) => l.amount)).toEqual(['Inbegrepen', '$10.00']);

        document.body.innerHTML = '';
        const dynamic = mount(cards, { isFixedPrice: false, selections: withFree, i18n: { included: 'Inbegrepen' } });
        expect(dynamic.lines.map((l: { amount: string }) => l.amount)).toEqual(['$0.00', '$10.00']);
    });
});

describe('required options', () => {
    it('reads complete only once something is chosen and no required option is left', () => {
        const c = mount(option(1, 'single', true, radio(1, '10')) + option(2, 'multi', false, box(2, '20')));
        expect(c.isComplete).toBe(false);

        input('20').checked = true;
        c.recompute();
        expect(c.isComplete).toBe(false);

        input('10').checked = true;
        c.recompute();
        expect(c.isComplete).toBe(true);
    });

    it('never reads complete for a bundle with no required options, picked or not', () => {
        const c = mount(option(1, 'multi', false, box(1, '10')));
        expect(c.requiredLeft).toBe(0);
        expect(c.isComplete).toBe(false);
        input('10').checked = true;
        c.recompute();
        expect(c.isComplete).toBe(false);
        expect(c.statusLabel).toBe('');
    });

    it('drives one status text: choices left, then complete', () => {
        const c = mount(
            option(1, 'single', true, radio(1, '10')) + option(2, 'multi', true, box(2, '20')),
            { i18n: { complete: 'Alles gekozen' } }
        );
        expect(c.requiredTotal).toBe(2);
        expect(c.statusLabel).toBe('2 required choices left');
        input('10').checked = true;
        c.recompute();
        expect(c.statusLabel).toBe('1 required choice left');
        input('20').checked = true;
        c.recompute();
        expect(c.statusLabel).toBe('Alles gekozen');
    });

    it('counts the required options left and marks add to cart as unavailable until answered', () => {
        const c = mount(option(1, 'single', true, radio(1, '10')) + option(2, 'multi', true, box(2, '20')) + option(3, 'multi', false, box(3, '30')));
        expect(c.requiredLeft).toBe(2);
        expect(c.requiredLeftLabel).toBe('2 required choices left');
        expect(submitButton().getAttribute('aria-disabled')).toBe('true');

        input('10').checked = true;
        input('20').checked = true;
        c.recompute();
        expect(c.requiredLeft).toBe(0);
        expect(submitButton().getAttribute('aria-disabled')).toBe('false');
    });

    it('marks every add to cart outside the form that joins it by the form attribute (layouts A and B)', () => {
        const root = document.createElement('div');
        root.innerHTML = `<script type="application/json">${JSON.stringify({ selections, ...priceConfig })}</script>`
            + '<aside><button type="submit" form="pdp-form" id="outside-add">Add</button>'
            + '<button type="submit" form="pdp-form" formnovalidate id="outside-wish">Wishlist</button></aside>'
            + '<div><button type="submit" form="pdp-form" id="slim-add">Add</button></div>'
            + `<form id="pdp-form" action="/checkout/cart/add/product/1/">${option(1, 'single', true, radio(1, '10'))}</form>`;
        document.body.append(root);
        const c = bundleOptions() as any;
        c.$el = root;
        c.$root = root;
        c.$nextTick = (cb?: () => void) => {
            cb?.();
            return Promise.resolve();
        };
        c.init();

        expect(document.getElementById('outside-add')!.getAttribute('aria-disabled')).toBe('true');
        expect(document.getElementById('slim-add')!.getAttribute('aria-disabled')).toBe('true');
        expect(document.getElementById('outside-wish')!.hasAttribute('aria-disabled')).toBe(false);

        input('10').checked = true;
        c.recompute();
        expect(document.getElementById('outside-add')!.getAttribute('aria-disabled')).toBe('false');
        expect(document.getElementById('slim-add')!.getAttribute('aria-disabled')).toBe('false');
    });

    it('refuses a submit with a required option unanswered and focuses that option', () => {
        const c = mount(option(1, 'single', true, radio(1, '10', true)) + option(2, 'multi', true, box(2, '20')));
        const event = new Event('submit', { cancelable: true });
        c.validateSubmit(event);
        expect(event.defaultPrevented).toBe(true);
        // The summary already says what is missing; the generic line under the options would repeat it.
        expect(c.needsSelection).toBe(false);
        expect(document.activeElement).toBe(input('20'));
    });

    it('lets Add to Wishlist save an unfinished configuration (formnovalidate)', () => {
        const c = mount(option(1, 'single', true, radio(1, '10')) + option(2, 'multi', true, box(2, '20')));
        const wishlist = document.createElement('button');
        wishlist.setAttribute('formnovalidate', '');
        const event = new SubmitEvent('submit', { cancelable: true, submitter: wishlist });
        c.validateSubmit(event);
        expect(event.defaultPrevented).toBe(false);
    });

    it('lets a complete configuration submit', () => {
        const c = mount(option(1, 'single', true, radio(1, '10', true)));
        const event = new Event('submit', { cancelable: true });
        c.validateSubmit(event);
        expect(event.defaultPrevented).toBe(false);
    });
});

describe('the qty field follows the chosen selection', () => {
    it('re-seeds to the new selection default on a card change and hides it for a fixed qty', () => {
        mount(option(1, 'single', true, radio(1, '10', true) + radio(1, '20'), qtyField(1, '3')));
        const wrap = document.querySelector<HTMLElement>('[data-bundle-qty]')!;
        const field = wrap.querySelector('input')!;

        input('20').checked = true;
        input('20').dispatchEvent(new Event('change', { bubbles: true }));
        expect(field.value).toBe('1');
        expect(field.disabled).toBe(true);
        expect(wrap.hidden).toBe(true);

        input('10').checked = true;
        input('10').dispatchEvent(new Event('change', { bubbles: true }));
        expect(field.value).toBe('1');
        expect(field.disabled).toBe(false);
        expect(wrap.hidden).toBe(false);
    });
});

describe('layout B: the hero card and the slim bar', () => {
    it('says how many of the required choices are made', () => {
        const c = mount(
            option(1, 'single', true, radio(1, '10', true)) + option(2, 'multi', true, box(2, '20')) + option(3, 'multi', false, box(3, '30')),
            { i18n: { madeOf: '%1 van %2 gemaakt' } }
        );
        expect(c.requiredTotal).toBe(2);
        expect(c.requiredMadeLabel).toBe('1 van 2 gemaakt');

        input('20').checked = true;
        c.recompute();
        expect(c.requiredMadeLabel).toBe('2 van 2 gemaakt');
    });

    it('says nothing about required choices when the bundle has none', () => {
        const c = mount(option(1, 'multi', false, box(1, '10', true)));
        expect(c.requiredMadeLabel).toBe('');
    });

    it('names the chosen pieces in page order for the slim bar', () => {
        const c = mount(option(1, 'single', true, radio(1, '20', true)) + option(2, 'multi', false, box(2, '10', true) + box(2, '30')));
        expect(c.chosenNames).toBe('Twenty, Ten');
        input('10').checked = false;
        c.recompute();
        expect(c.chosenNames).toBe('Twenty');
    });

    it('keeps the slim bar qty and the posted qty equal, both ways, and ignores an option qty', () => {
        mount(
            option(1, 'single', true, radio(1, '10', true), qtyField(1, '1'))
            + '<input type="number" name="qty" value="1"><input type="number" data-qty-mirror value="1">'
        );
        const real = document.querySelector<HTMLInputElement>('input[name="qty"]')!;
        const mirror = document.querySelector<HTMLInputElement>('[data-qty-mirror]')!;

        mirror.value = '4';
        mirror.dispatchEvent(new Event('input', { bubbles: true }));
        expect(real.value).toBe('4');

        real.value = '2';
        real.dispatchEvent(new Event('change', { bubbles: true }));
        expect(mirror.value).toBe('2');

        const optionQty = document.querySelector<HTMLInputElement>('[name="bundle_option_qty[1]"]')!;
        optionQty.value = '7';
        optionQty.dispatchEvent(new Event('input', { bubbles: true }));
        expect(real.value).toBe('2');
        expect(mirror.value).toBe('2');
    });

    it('shows the slim bar only once the hero card has scrolled up out of view', () => {
        let observe: ((entries: Partial<IntersectionObserverEntry>[]) => void) | undefined;
        const original = globalThis.IntersectionObserver;
        globalThis.IntersectionObserver = class {
            constructor(cb: (entries: Partial<IntersectionObserverEntry>[]) => void) {
                observe = cb;
            }
            observe() {}
            disconnect() {}
        } as unknown as typeof IntersectionObserver;
        try {
            const c = mount(option(1, 'single', true, radio(1, '10', true)) + '<div data-bundle-hero></div>');
            expect(observe).toBeDefined();
            expect(c.heroOut).toBe(false);

            observe!([{ isIntersecting: false, boundingClientRect: { top: -40 } as DOMRectReadOnly }]);
            expect(c.heroOut).toBe(true);

            observe!([{ isIntersecting: true, boundingClientRect: { top: 10 } as DOMRectReadOnly }]);
            expect(c.heroOut).toBe(false);

            // below the fold, not yet reached: no bar
            observe!([{ isIntersecting: false, boundingClientRect: { top: 900 } as DOMRectReadOnly }]);
            expect(c.heroOut).toBe(false);
        } finally {
            globalThis.IntersectionObserver = original;
        }
    });

    it('does not observe anything on a page without a hero card', () => {
        let made = 0;
        const original = globalThis.IntersectionObserver;
        globalThis.IntersectionObserver = class {
            constructor() {
                made++;
            }
            observe() {}
            disconnect() {}
        } as unknown as typeof IntersectionObserver;
        try {
            const c = mount(option(1, 'single', true, radio(1, '10', true)));
            expect(made).toBe(0);
            expect(c.heroOut).toBe(false);
        } finally {
            globalThis.IntersectionObserver = original;
        }
    });
});

describe('layout C: steps', () => {
    /** One step as options.phtml renders it for layout C: open, so it works without JS. */
    function step(id: number, kind: 'single' | 'multi', required: boolean, cards: string): string {
        return `<details class="bundle-step" data-step="${id}" open><summary>Step ${id}</summary>${option(id, kind, required, cards)}</details>`;
    }
    function priced(html: string, name: string, price: string): string {
        return `<label>${html}<strong>${name}</strong><span data-price>${price}</span></label>`;
    }
    const steps = () => Array.from(document.querySelectorAll<HTMLDetailsElement>('details[data-step]'));
    const openIds = () => steps().filter((d) => d.open).map((d) => d.dataset.step);
    const pick = (sid: string) => {
        input(sid).checked = true;
        input(sid).dispatchEvent(new Event('change', { bubbles: true }));
    };

    it('folds every step but the first unanswered required one', () => {
        mount(step(1, 'single', true, radio(1, '10', true)) + step(2, 'single', true, radio(2, '20')) + step(3, 'multi', false, box(3, '30')));
        expect(openIds()).toEqual(['2']);
    });

    it('opens the next unanswered required step once a single choice is picked, then none', () => {
        mount(step(1, 'single', true, radio(1, '10')) + step(2, 'multi', false, box(2, '20')) + step(3, 'single', true, radio(3, '30')));
        expect(openIds()).toEqual(['1']);
        pick('10');
        expect(openIds()).toEqual(['3']);
        pick('30');
        expect(openIds()).toEqual([]);
    });

    it('keeps a multi-choice step open while pieces are added', () => {
        mount(step(1, 'multi', true, box(1, '10') + box(1, '20')) + step(2, 'single', true, radio(2, '30')));
        pick('10');
        expect(openIds()).toEqual(['1']);
    });

    it('closes the others when a step is opened by hand', () => {
        mount(step(1, 'single', true, radio(1, '10')) + step(2, 'single', true, radio(2, '20')));
        const second = steps()[1];
        second.open = true;
        second.dispatchEvent(new Event('toggle'));
        expect(openIds()).toEqual(['2']);
    });

    it('opens a folded required step on a refused submit and focuses its choice', () => {
        const c = mount(step(1, 'multi', true, box(1, '10')) + step(2, 'multi', false, box(2, '20')));
        const second = steps()[1];
        second.open = true;
        second.dispatchEvent(new Event('toggle'));
        expect(openIds()).toEqual(['2']);
        const event = new Event('submit', { cancelable: true });
        c.validateSubmit(event);
        expect(event.defaultPrevented).toBe(true);
        expect(openIds()).toEqual(['1']);
        expect(document.activeElement).toBe(input('10'));
    });

    it('opens the step of the first invalid control the browser reports', () => {
        mount(step(1, 'single', true, radio(1, '10')) + step(2, 'single', true, radio(2, '20')) + step(3, 'multi', false, box(3, '30')));
        steps().forEach((d) => (d.open = d.dataset.step === '3'));
        input('10').dispatchEvent(new Event('invalid', { cancelable: true }));
        input('20').dispatchEvent(new Event('invalid', { cancelable: true }));
        expect(openIds()).toEqual(['1']);
    });

    it('describes a step: what was chosen, and which action its folded line offers', () => {
        const c = mount(
            step(1, 'single', true, priced(radio(1, '10', true), 'Ten', 'Included'))
            + step(2, 'multi', false, priced(box(2, '20'), 'Twenty', '+ $20.00'))
            + step(3, 'single', true, radio(3, '30')),
            { i18n: { change: 'Wijzig', add: 'Voeg toe', choose: 'Kies' } }
        );
        expect(c.stepDone(1)).toBe(true);
        expect(c.stepChosen(1)).toBe('Ten · Included');
        expect(c.stepAction(1)).toBe('Wijzig');
        expect(c.stepDone(2)).toBe(false);
        expect(c.stepChosen(2)).toBe('');
        expect(c.stepAction(2)).toBe('Voeg toe');
        expect(c.stepAction(3)).toBe('Kies');
    });

    it('leaves a page without steps alone', () => {
        const c = mount(option(1, 'single', true, radio(1, '10')));
        expect(c.stepDone(1)).toBe(false);
        expect(steps()).toEqual([]);
    });
});
