/**
 * Invoker command fallback for header side panels (#1023).
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { runDialogCommand } from '../../ts/dialog-command';

function panel(open: boolean): HTMLDialogElement {
    const dialog = document.createElement('dialog');
    dialog.id = 'panel';
    if (open) {
        dialog.setAttribute('open', '');
    }
    dialog.showModal = vi.fn();
    dialog.close = vi.fn();
    document.body.append(dialog);
    return dialog;
}

function invoker(command: string, target = 'panel'): HTMLButtonElement {
    const button = document.createElement('button');
    button.setAttribute('commandfor', target);
    button.setAttribute('command', command);
    button.innerHTML = '<svg></svg>';
    document.body.append(button);
    return button;
}

function click(target: Element): MouseEvent {
    const event = new MouseEvent('click', { bubbles: true });
    Object.defineProperty(event, 'target', { value: target });
    return event;
}

describe('runDialogCommand', () => {
    afterEach(() => {
        document.body.innerHTML = '';
    });

    it('opens the target dialog as a modal, also from a click on the icon inside', () => {
        const dialog = panel(false);
        runDialogCommand(click(invoker('show-modal').querySelector('svg')!));
        expect(dialog.showModal).toHaveBeenCalledOnce();
    });

    it('closes an open target dialog', () => {
        const dialog = panel(true);
        runDialogCommand(click(invoker('close')));
        expect(dialog.close).toHaveBeenCalledOnce();
    });

    it('does not reopen an open dialog', () => {
        const dialog = panel(true);
        runDialogCommand(click(invoker('show-modal')));
        expect(dialog.showModal).not.toHaveBeenCalled();
    });

    it('ignores disabled buttons, unknown commands and missing targets', () => {
        const dialog = panel(false);
        const disabled = invoker('show-modal');
        disabled.disabled = true;
        runDialogCommand(click(disabled));
        runDialogCommand(click(invoker('toggle-popover')));
        runDialogCommand(click(invoker('show-modal', 'nope')));
        expect(dialog.showModal).not.toHaveBeenCalled();
    });
});
