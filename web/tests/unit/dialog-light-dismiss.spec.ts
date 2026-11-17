/**
 * Backdrop close fallback for `closedby="any"` dialogs (#1023).
 */
import { describe, expect, it, vi } from 'vitest';
import { closeOnBackdrop } from '../../ts/dialog-light-dismiss';

function openDialog(closedby: string | null): HTMLDialogElement {
    const dialog = document.createElement('dialog');
    if (closedby !== null) {
        dialog.setAttribute('closedby', closedby);
    }
    dialog.setAttribute('open', '');
    dialog.close = vi.fn();
    dialog.getBoundingClientRect = () => ({ left: 100, right: 400, top: 0, bottom: 800 }) as DOMRect;
    document.body.append(dialog);
    return dialog;
}

function clickAt(target: Element, clientX: number, clientY: number): MouseEvent {
    const event = new MouseEvent('click', { bubbles: true, clientX, clientY });
    Object.defineProperty(event, 'target', { value: target });
    return event;
}

describe('closeOnBackdrop', () => {
    it('closes on a click outside the dialog box', () => {
        const dialog = openDialog('any');
        closeOnBackdrop(clickAt(dialog, 50, 300));
        expect(dialog.close).toHaveBeenCalledOnce();
    });

    it('keeps the dialog open on a click inside its box', () => {
        const dialog = openDialog('any');
        closeOnBackdrop(clickAt(dialog, 200, 300));
        expect(dialog.close).not.toHaveBeenCalled();
    });

    it('ignores dialogs that did not opt in', () => {
        const dialog = openDialog(null);
        closeOnBackdrop(clickAt(dialog, 50, 300));
        expect(dialog.close).not.toHaveBeenCalled();
    });

    it('ignores clicks on anything but a dialog', () => {
        const dialog = openDialog('any');
        closeOnBackdrop(clickAt(document.body, 50, 300));
        expect(dialog.close).not.toHaveBeenCalled();
    });
});
