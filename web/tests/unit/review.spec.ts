/**
 * Review star-rating input: island-seeded required rating ids, hover
 * previewing over the committed value, and validate() blocking submit until
 * every required rating is set (the legacy rating-required rule).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import review from '../../ts/components/review';

function make(requiredIds: number[] | null) {
    const el = document.createElement('div');
    if (requiredIds) {
        el.innerHTML = `<script type="application/json">${JSON.stringify(requiredIds)}</script>`;
    }
    document.body.append(el);
    const component = review() as any;
    component.$el = el;
    component.init();
    return component;
}

function submitEvent() {
    const event = new Event('submit', { cancelable: true });
    vi.spyOn(event, 'preventDefault');
    return event;
}

beforeEach(() => {
    document.body.innerHTML = '';
});

describe('init', () => {
    it('seeds the required rating ids from the island', () => {
        expect(make([1, 2]).requiredIds).toEqual([1, 2]);
    });

    it('requires nothing without an island', () => {
        expect(make(null).requiredIds).toEqual([]);
    });
});

describe('set / isFilled', () => {
    it('records the option id for posting and the star value for display', () => {
        const c = make([1]);
        c.set(1, 4, 14);
        expect(c.selected[1]).toBe(14);
        expect(c.selectedValue[1]).toBe(4);
    });

    it('fills stars up to the selected value', () => {
        const c = make([1]);
        c.set(1, 3, 13);
        expect(c.isFilled(1, 3)).toBe(true);
        expect(c.isFilled(1, 4)).toBe(false);
    });

    it('hover preview wins over the committed value', () => {
        const c = make([1]);
        c.set(1, 2, 12);
        c.hover[1] = 5;
        expect(c.isFilled(1, 5)).toBe(true);
    });

    it('nothing is filled before any interaction', () => {
        const c = make([1]);
        expect(c.isFilled(1, 1)).toBe(false);
    });
});

describe('validate', () => {
    it('blocks submit while a required rating is missing', () => {
        const c = make([1, 2]);
        c.set(1, 5, 15);
        const event = submitEvent();
        c.validate(event);
        expect(event.preventDefault).toHaveBeenCalled();
        expect(c.needsRating).toBe(true);
    });

    it('lets submit through once every required rating is set', () => {
        const c = make([1, 2]);
        c.set(1, 5, 15);
        c.set(2, 4, 24);
        const event = submitEvent();
        c.validate(event);
        expect(event.preventDefault).not.toHaveBeenCalled();
        expect(c.needsRating).toBe(false);
    });

    it('setting a rating clears the validation message', () => {
        const c = make([1]);
        c.validate(submitEvent());
        expect(c.needsRating).toBe(true);
        c.set(1, 1, 11);
        expect(c.needsRating).toBe(false);
    });
});
