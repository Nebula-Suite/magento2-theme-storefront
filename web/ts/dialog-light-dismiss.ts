/**
 * Backdrop close for modal dialogs marked `closedby="any"` in browsers that do not implement the
 * attribute yet. A click on the backdrop targets the dialog itself, so a dialog target hit outside
 * the dialog's box is a backdrop click. Escape and the close button work without this.
 */

/**
 * Close the dialog when the click landed on its backdrop.
 *
 * @param {MouseEvent} event
 * @returns {void}
 */
export function closeOnBackdrop(event: MouseEvent): void {
    const dialog = event.target;
    if (!(dialog instanceof HTMLDialogElement) || !dialog.open || dialog.getAttribute('closedby') !== 'any') {
        return;
    }
    const box = dialog.getBoundingClientRect();
    const inside = event.clientX >= box.left && event.clientX <= box.right
        && event.clientY >= box.top && event.clientY <= box.bottom;
    if (!inside) {
        dialog.close();
    }
}

/**
 * Listen for backdrop clicks unless the browser closes `closedby="any"` dialogs itself.
 *
 * @returns {void}
 */
export default function initDialogLightDismiss(): void {
    if ('closedBy' in HTMLDialogElement.prototype) {
        return;
    }
    document.addEventListener('click', closeOnBackdrop);
}
