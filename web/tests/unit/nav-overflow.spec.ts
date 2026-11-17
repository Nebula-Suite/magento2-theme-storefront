/**
 * Menu bar overflow: items that do not fit leave the row from the end and reappear under "More".
 * Widths are faked on the list, since jsdom does not lay anything out.
 */
import { describe, expect, it } from 'vitest';
import navOverflow from '../../ts/components/nav-overflow';

/**
 * Builds a bar of `count` items where each visible item adds 100px to the list's scroll width.
 *
 * @param count number of top-level items
 * @param room clientWidth of the list
 * @returns the component with its element wired up
 */
function bar(count: number, room: number) {
    const nav = document.createElement('nav');
    nav.innerHTML = `<ul data-nav-list>${'<li data-nav-item></li>'.repeat(count)}`
        + `<li data-nav-more hidden>${'<div data-nav-more-item hidden><a></a><a></a></div>'.repeat(count)}</li></ul>`;
    const list = nav.querySelector<HTMLElement>('[data-nav-list]')!;
    const visible = () => nav.querySelectorAll('[data-nav-item]:not([hidden])').length;
    Object.defineProperty(list, 'clientWidth', { value: room, configurable: true });
    Object.defineProperty(list, 'scrollWidth', { get: () => visible() * 100 });
    const c = navOverflow();
    (c as unknown as { $el: HTMLElement }).$el = nav;
    return { c, nav };
}

describe('measure', () => {
    it('leaves a bar that fits alone', () => {
        const { c, nav } = bar(4, 400);
        c.measure();
        expect(nav.querySelector<HTMLElement>('[data-nav-more]')!.hidden).toBe(true);
        expect(nav.querySelectorAll('[data-nav-item][hidden]').length).toBe(0);
    });

    it('moves trailing items under More when the bar is too narrow', () => {
        const { c, nav } = bar(5, 300);
        c.measure();
        expect(nav.querySelector<HTMLElement>('[data-nav-more]')!.hidden).toBe(false);
        const hiddenItems = [...nav.querySelectorAll<HTMLElement>('[data-nav-item]')].map((i) => i.hidden);
        expect(hiddenItems).toEqual([false, false, false, true, true]);
        const shownEntries = [...nav.querySelectorAll<HTMLElement>('[data-nav-more-item]')].map((e) => !e.hidden);
        expect(shownEntries).toEqual([false, false, false, true, true]);
    });

    it('restores items when the bar grows again', () => {
        const { c, nav } = bar(5, 300);
        c.measure();
        Object.defineProperty(nav.querySelector('[data-nav-list]'), 'clientWidth', { value: 600, configurable: true });
        c.measure();
        expect(nav.querySelector<HTMLElement>('[data-nav-more]')!.hidden).toBe(true);
        expect(nav.querySelectorAll('[data-nav-item][hidden]').length).toBe(0);
    });

    it('shows a parent moved under More together with its children', () => {
        const { c, nav } = bar(5, 300);
        c.measure();
        const groups = [...nav.querySelectorAll<HTMLElement>('[data-nav-more-item]')];
        expect(groups.map((g) => g.hidden)).toEqual([true, true, true, false, false]);
        expect(groups[3].querySelectorAll('a').length).toBe(2);
        expect(groups[3].querySelectorAll('a[hidden]').length).toBe(0);
    });
});
