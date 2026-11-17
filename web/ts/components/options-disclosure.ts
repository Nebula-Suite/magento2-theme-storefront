/**
 * Reopens the PDP custom options disclosure when a control inside it fails
 * native validation. A closed <details> hides the control, so the browser could
 * neither focus it nor show its message and the submit would fail silently.
 * `invalid` does not bubble, hence the capture listener.
 */
export default function initOptionsDisclosure(): void {
    document.querySelectorAll<HTMLDetailsElement>('details[data-nft-options-disclosure]').forEach((details) => {
        details.addEventListener(
            'invalid',
            () => {
                details.open = true;
            },
            true,
        );
    });
}
