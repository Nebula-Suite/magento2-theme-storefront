/**
 * NFT show/hide password toggle (CSP-safe).
 *
 * Wraps a password input in the shared form-field partial. Flips the input
 * between `password` and `text` and swaps the eye / eye-slash icon. Uses only
 * bare-property expressions (`fieldType`, `visible`, `!visible`) so it works
 * under the @alpinejs/csp evaluator with CSP in enforce mode.
 */
export interface PasswordToggle {
    visible: boolean;
    fieldType: 'password' | 'text';
    toggle(): void;
}

export default function passwordToggle(): PasswordToggle {
    return {
        visible: false,
        fieldType: 'password',
        toggle(): void {
            this.visible = !this.visible;
            this.fieldType = this.visible ? 'text' : 'password';
        },
    };
}
