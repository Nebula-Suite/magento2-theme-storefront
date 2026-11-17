/**
 * Invoker commands (`commandfor` + `command`) for header side panels in browsers that do not
 * implement them yet (Firefox < 144, Safari < 26.2). Only the dialog commands the header uses
 * are handled; where the browser supports invokers this never listens.
 */

/**
 * Run the `show-modal` or `close` command of a clicked invoker button on its target dialog.
 *
 * @param {MouseEvent} event
 * @returns {void}
 */
export function runDialogCommand(event: MouseEvent): void {
    if (!(event.target instanceof Element)) {
        return;
    }
    const button = event.target.closest<HTMLButtonElement>('button[commandfor][command]');
    const dialog = button ? document.getElementById(button.getAttribute('commandfor') ?? '') : null;
    if (!button || button.disabled || !(dialog instanceof HTMLDialogElement)) {
        return;
    }
    const command = button.getAttribute('command');
    if (command === 'show-modal' && !dialog.open) {
        dialog.showModal();
    } else if (command === 'close' && dialog.open) {
        dialog.close();
    }
}

/**
 * Listen for invoker clicks unless the browser runs `commandfor` commands itself.
 *
 * @returns {void}
 */
export default function initDialogCommand(): void {
    if ('commandForElement' in HTMLButtonElement.prototype) {
        return;
    }
    document.addEventListener('click', runDialogCommand);
}
