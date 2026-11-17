/**
 * Top navigation component: popover dropdowns opened by hover and focus with a close delay,
 * full width panels on openId, the mobile panel mirrored from its popover, and escapeClose
 * closing every surface in one call (the CSP build only allows a single statement per
 * template expression). jsdom has no popover state, so showPopover, hidePopover and
 * :popover-open are faked on the elements.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import navigation, { CLOSE_DELAY } from '../../ts/components/navigation';

/**
 * Gives an element a fake popover state that `matches(':popover-open')` reports.
 *
 * @param el an element carrying the popover attribute
 * @returns the element
 */
function fakePopover(el: HTMLElement): HTMLElement {
    let open = false;
    const matches = el.matches.bind(el);
    vi.spyOn(el, 'matches').mockImplementation((selector: string) => (selector === ':popover-open' ? open : matches(selector)));
    el.showPopover = vi.fn(() => {
        open = true;
    });
    el.hidePopover = vi.fn(() => {
        open = false;
    });
    return el;
}

/**
 * Renders a bar with a popover dropdown (item 1), a full width panel (item 2), a foreign
 * popover and the mobile panel with its toggle.
 *
 * @returns the elements under test
 */
function render() {
    document.body.innerHTML = `
        <ul>
            <li data-nav-item><a href="/one">One</a><div id="nft-nav-panel-1" popover data-nav-panel><a href="/a">A</a></div></li>
            <li data-nav-item><button id="nft-nav-trigger-2" aria-controls="nft-nav-panel-2" aria-expanded="false">Two</button></li>
            <li data-nav-more><button aria-controls="nft-nav-panel-more" aria-expanded="false">More</button><div id="nft-nav-panel-more" popover data-nav-panel></div></li>
        </ul>
        <div id="nft-nav-panel-2"><a href="/b">B</a></div>
        <button popovertarget="nft-nav-mobile">Menu</button>
        <div id="nft-nav-mobile" popover data-nav-mobile><a href="/m">M</a></div>
        <div id="switcher" popover></div>`;
    const byId = (id: string) => document.getElementById(id) as HTMLElement;
    const toggle = document.querySelector<HTMLElement>('[popovertarget]')!;
    toggle.getClientRects = () => [{}] as unknown as DOMRectList;
    return {
        dropdown: fakePopover(byId('nft-nav-panel-1')),
        more: fakePopover(byId('nft-nav-panel-more')),
        mobile: fakePopover(byId('nft-nav-mobile')),
        switcher: fakePopover(byId('switcher')),
        wideTrigger: byId('nft-nav-trigger-2'),
        wide: byId('nft-nav-panel-2'),
        toggle,
    };
}

/**
 * A toggle event as the browser fires it on a popover.
 *
 * @param target the popover
 * @param newState its new state
 * @returns the event
 */
function toggled(target: HTMLElement, newState: 'open' | 'closed'): ToggleEvent {
    return { target, newState } as unknown as ToggleEvent;
}

beforeEach(() => {
    vi.useFakeTimers();
});

afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
});

describe('desktop dropdown', () => {
    it('shows a popover panel with its trigger as the source', () => {
        const { dropdown } = render();
        const c = navigation();
        c.open(1);
        expect(dropdown.showPopover).toHaveBeenCalledWith({ source: dropdown.previousElementSibling });
        c.open(1);
        expect(dropdown.showPopover).toHaveBeenCalledTimes(1);
        expect(c.openId).toBeNull();
    });

    it('opens a full width panel on openId and hides an open dropdown first', () => {
        const { dropdown } = render();
        const c = navigation();
        c.open(1);
        c.open(2);
        expect(dropdown.hidePopover).toHaveBeenCalled();
        expect(c.isOpen(2)).toBe(true);
    });

    it('waits before closing, so moving into the panel keeps it open', () => {
        const { dropdown } = render();
        const c = navigation();
        c.open(1);
        c.close();
        vi.advanceTimersByTime(CLOSE_DELAY - 1);
        c.open(1);
        vi.advanceTimersByTime(CLOSE_DELAY);
        expect(dropdown.hidePopover).not.toHaveBeenCalled();
        c.close();
        vi.advanceTimersByTime(CLOSE_DELAY);
        expect(dropdown.hidePopover).toHaveBeenCalledTimes(1);
    });

    it('toggles a full width panel and closes it again', () => {
        const { more } = render();
        const c = navigation();
        more.showPopover();
        c.toggle(2);
        expect(more.hidePopover).toHaveBeenCalled();
        expect(c.isOpen(2)).toBe(true);
        c.toggle(2);
        expect(c.openId).toBeNull();
    });

    it('closes once focus leaves the scope, not while it moves inside', () => {
        const { dropdown } = render();
        const c = navigation();
        const item = dropdown.parentElement!;
        c.open(1);
        const leave = (next: Element | null) => {
            (c as unknown as { $event: Partial<FocusEvent> }).$event = { currentTarget: item, relatedTarget: next };
            c.focusOut();
        };
        leave(dropdown.querySelector('a'));
        leave(null);
        expect(dropdown.hidePopover).not.toHaveBeenCalled();
        leave(document.body);
        expect(dropdown.hidePopover).toHaveBeenCalled();
    });
});

describe('panelToggled', () => {
    it('mirrors the popover on the trigger and closes a full width panel', () => {
        const { more } = render();
        const c = navigation();
        const trigger = more.previousElementSibling!;
        c.toggle(2);
        c.panelToggled(toggled(more, 'open'));
        expect(trigger.getAttribute('aria-expanded')).toBe('true');
        expect(c.openId).toBeNull();
        c.panelToggled(toggled(more, 'closed'));
        expect(trigger.getAttribute('aria-expanded')).toBe('false');
    });

    it('leaves a link trigger without aria-expanded alone', () => {
        const { dropdown } = render();
        navigation().panelToggled(toggled(dropdown, 'open'));
        expect(dropdown.previousElementSibling!.hasAttribute('aria-expanded')).toBe(false);
    });
});

describe('mobile panel', () => {
    it('mirrors the popover state and collapses the accordion on close', () => {
        const { mobile } = render();
        const c = navigation();
        c.mobileToggled(toggled(mobile, 'open'));
        expect(c.mobileOpen).toBe(true);
        c.toggleExpand(3);
        c.mobileToggled(toggled(mobile, 'closed'));
        expect(c.mobileOpen).toBe(false);
        expect(c.expandedId).toBeNull();
    });

    it('expands one parent at a time and re-toggles closed', () => {
        const c = navigation();
        c.toggleExpand(1);
        c.toggleExpand(2);
        expect(c.isExpanded(1)).toBe(false);
        expect(c.isExpanded(2)).toBe(true);
        c.toggleExpand(2);
        expect(c.isExpanded(2)).toBe(false);
    });
});

describe('escapeClose', () => {
    it('closes the dropdown and returns focus from inside it to its trigger', () => {
        const { dropdown } = render();
        const c = navigation();
        c.open(1);
        dropdown.querySelector('a')!.focus();
        c.escapeClose();
        expect(dropdown.hidePopover).toHaveBeenCalled();
        expect(document.activeElement).toBe(dropdown.previousElementSibling);
    });

    it('closes a full width panel and returns focus to its named trigger', () => {
        const { wide, wideTrigger } = render();
        const c = navigation();
        c.toggle(2);
        wide.querySelector('a')!.focus();
        c.escapeClose();
        expect(c.openId).toBeNull();
        expect(document.activeElement).toBe(wideTrigger);
    });

    it('returns focus from the mobile panel to the visible toggle', () => {
        const { mobile, toggle } = render();
        const c = navigation();
        mobile.showPopover();
        mobile.querySelector('a')!.focus();
        c.escapeClose();
        expect(mobile.hidePopover).toHaveBeenCalled();
        expect(document.activeElement).toBe(toggle);
    });

    it('leaves focus where it is when it was not in the menu', () => {
        const { dropdown, toggle } = render();
        const c = navigation();
        c.open(1);
        toggle.focus();
        c.escapeClose();
        expect(dropdown.hidePopover).toHaveBeenCalled();
        expect(document.activeElement).toBe(toggle);
    });

    it('leaves the menus to the browser while another popover is open', () => {
        const { mobile, switcher } = render();
        const c = navigation();
        mobile.showPopover();
        switcher.showPopover();
        c.escapeClose();
        expect(mobile.hidePopover).not.toHaveBeenCalled();
    });
});

describe('bfcache restore (#1104)', () => {
    it('closes the open dropdown and the mobile panel', () => {
        const c = navigation();
        c.init();
        const mobile = fakePopover(document.getElementById('nft-nav-mobile') as HTMLElement);
        c.open(2);
        mobile.showPopover();
        window.dispatchEvent(new CustomEvent('nft-bfcache-restore'));
        expect(c.openId).toBeNull();
        expect(mobile.hidePopover).toHaveBeenCalled();
    });
});
