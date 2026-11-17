/**
 * Open state for a native <dialog> driven by the x-htmldialog plugin.
 *
 * The plugin turns `x-show="open"` into showModal()/close() and calls `close` on Escape and,
 * with `x-htmldialog.closeby.any`, on a backdrop click. The browser returns focus to the opener.
 */
export interface DialogComponent {
    open: boolean;
    show(): void;
    close(): void;
}

/**
 * Create the shared dialog state.
 *
 * @returns {AlpineComponent<DialogComponent>}
 */
export default function dialog(): AlpineComponent<DialogComponent> {
    return {
        open: false,
        show() {
            this.open = true;
        },
        close() {
            this.open = false;
        },
    };
}
