/**
 * "Email to a Friend" recipient rows: one server-rendered row plus added rows
 * up to the configured maximum, with stable keys so removing a middle row
 * never renumbers the others.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import sendFriend from '../../ts/components/send-friend';

function make(max?: string) {
    const el = document.createElement('form');
    if (max !== undefined) {
        el.dataset.max = max;
    }
    document.body.append(el);
    const component = sendFriend() as any;
    component.$el = el;
    component.init();
    return component;
}

beforeEach(() => {
    document.body.innerHTML = '';
});

describe('init', () => {
    it('reads the configured maximum', () => {
        expect(make('5').max).toBe(5);
    });

    it('falls back to a single recipient without a usable maximum', () => {
        expect(make().max).toBe(1);
        expect(make('zero').max).toBe(1);
        expect(make('0').max).toBe(1);
    });
});

describe('add / remove', () => {
    it('adds rows up to the maximum, counting the server-rendered row', () => {
        const c = make('3');
        expect(c.canAdd).toBe(true);
        c.add();
        c.add();
        expect(c.extra).toEqual([1, 2]);
        expect(c.canAdd).toBe(false);
        c.add();
        expect(c.extra).toEqual([1, 2]);
    });

    it('never adds when the maximum is one', () => {
        const c = make('1');
        expect(c.canAdd).toBe(false);
        c.add();
        expect(c.extra).toEqual([]);
    });

    it('removes by key without renumbering the remaining rows', () => {
        const c = make('4');
        c.add();
        c.add();
        c.add();
        c.remove(2);
        expect(c.extra).toEqual([1, 3]);
        c.add();
        expect(c.extra).toEqual([1, 3, 4]);
    });
});
