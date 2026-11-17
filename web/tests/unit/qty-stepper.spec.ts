/**
 * Qty stepper enhancement: the −/+ buttons step the native number input,
 * clamping to its own min/max/step, firing input/change like a keystroke,
 * and reflecting the bounds on the buttons' disabled state.
 *
 * initQtyStepper installs document-level delegated listeners, so it runs
 * exactly ONCE for this file (in the first test, with DOM present, which
 * also covers the initial bound-state sync); every later test reuses those
 * listeners against a fresh body.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import initQtyStepper from '../../ts/qty-stepper';

function stepper(attrs: string): void {
    document.body.innerHTML = `
        <div class="qty-stepper">
            <button type="button" data-qty-step="-1">−</button>
            <input type="number" ${attrs}>
            <button type="button" data-qty-step="1">+</button>
        </div>`;
}

const field = () => document.querySelector<HTMLInputElement>('.qty-stepper > input')!;
const minus = () => document.querySelector<HTMLButtonElement>('[data-qty-step="-1"]')!;
const plus = () => document.querySelector<HTMLButtonElement>('[data-qty-step="1"]')!;
const click = (el: Element) => el.dispatchEvent(new MouseEvent('click', { bubbles: true }));

beforeEach(() => {
    document.body.innerHTML = '';
});

describe('qty stepper', () => {
    it('syncs the initial bound state for steppers present at load', () => {
        stepper('value="5" min="1" max="5"');
        initQtyStepper(); // the single init for this file, see the header note
        expect(plus().disabled).toBe(true);
        expect(minus().disabled).toBe(false);
    });

    it('steps by one by default and fires input and change', () => {
        stepper('value="2" min="1" max="10"');
        const events: string[] = [];
        field().addEventListener('input', () => events.push('input'));
        field().addEventListener('change', () => events.push('change'));
        click(plus());
        expect(field().value).toBe('3');
        expect(events).toEqual(['input', 'change']);
        click(minus());
        expect(field().value).toBe('2');
    });

    it('respects the step attribute', () => {
        stepper('value="1" step="2"');
        click(plus());
        expect(field().value).toBe('3');
    });

    it('clamps at max and disables the plus button there', () => {
        stepper('value="9" min="1" max="10"');
        click(plus());
        expect(field().value).toBe('10');
        expect(plus().disabled).toBe(true);
        click(plus());
        expect(field().value).toBe('10');
    });

    it('does not fire events when already at the min', () => {
        stepper('value="1" min="1"');
        const change = vi.fn();
        field().addEventListener('change', change);
        click(minus());
        expect(field().value).toBe('1');
        expect(change).not.toHaveBeenCalled();
    });

    it('steps an empty field from the min when one is set', () => {
        stepper('value="" min="1" max="10"');
        click(plus());
        expect(field().value).toBe('2');
    });

    it('steps an empty field from zero without a min', () => {
        stepper('value=""');
        click(plus());
        expect(field().value).toBe('1');
    });

    it('normalises float steps without trailing noise', () => {
        stepper('value="0.1" step="0.1"');
        click(plus());
        expect(field().value).toBe('0.2');
    });

    it('re-syncs the buttons when the field is typed in directly', () => {
        stepper('value="5" min="1" max="10"');
        field().value = '10';
        field().dispatchEvent(new Event('input', { bubbles: true }));
        expect(plus().disabled).toBe(true);
        expect(minus().disabled).toBe(false);
    });

    it('leaves both buttons enabled while the typed value is not a number', () => {
        stepper('value="5" min="1" max="10"');
        field().value = '';
        field().dispatchEvent(new Event('input', { bubbles: true }));
        expect(plus().disabled).toBe(false);
        expect(minus().disabled).toBe(false);
    });

    it('ignores clicks outside a stepper', () => {
        document.body.innerHTML = '<button data-qty-step="1">+</button>';
        expect(() =>
            click(document.querySelector('button')!)
        ).not.toThrow();
    });
});
