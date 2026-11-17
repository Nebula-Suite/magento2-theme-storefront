/**
 * Wishlist icon: a guest opens the account panel, a customer follows the link.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import wishlist from '../../ts/components/wishlist';
import * as globalsModule from '../../ts/util/globals';

function panel(): HTMLDialogElement {
    const dialog = document.createElement('dialog');
    dialog.id = 'nft-account-panel';
    dialog.showModal = vi.fn();
    document.body.append(dialog);
    return dialog;
}

function click(isLoggedIn: boolean): { event: Event; dialog: HTMLDialogElement } {
    vi.spyOn(globalsModule, 'globals').mockReturnValue({ isLoggedIn } as ReturnType<typeof globalsModule.globals>);
    const dialog = panel();
    const event = new Event('click', { cancelable: true });
    (wishlist() as any).openLogin(event);
    return { event, dialog };
}

afterEach(() => {
    vi.restoreAllMocks();
    document.body.innerHTML = '';
});

describe('openLogin', () => {
    it('opens the account panel for a guest and stops the navigation', () => {
        const { event, dialog } = click(false);
        expect(event.defaultPrevented).toBe(true);
        expect(dialog.showModal).toHaveBeenCalled();
    });

    it('leaves the link alone for a logged-in customer', () => {
        const { event, dialog } = click(true);
        expect(event.defaultPrevented).toBe(false);
        expect(dialog.showModal).not.toHaveBeenCalled();
    });

    it('leaves the link alone when the panel is missing', () => {
        vi.spyOn(globalsModule, 'globals').mockReturnValue({ isLoggedIn: false } as ReturnType<typeof globalsModule.globals>);
        const event = new Event('click', { cancelable: true });
        (wishlist() as any).openLogin(event);
        expect(event.defaultPrevented).toBe(false);
    });
});
