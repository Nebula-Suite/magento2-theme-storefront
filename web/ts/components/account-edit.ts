/**
 * Account information form: Magento's email-change contract, on the client side of it.
 *
 * `Customer\Controller\Account\EditPost` only accepts a new address when the post carries
 * `change_email`, and restores the stored one when it does not — then saves everything else
 * and reports success. So a form that renders an editable email input and never sends that
 * flag tells the shopper their address changed when it did not. That is what this component
 * exists to prevent, and it is the reason the flag is derived from the value rather than
 * from a checkbox nobody would tick.
 *
 * The controller also authenticates the shopper before it will take a new address
 * (`processChangeEmailRequest`), using the same `current_password` field the password change
 * uses. So the challenge has to appear for either reason and for neither otherwise: a
 * shopper fixing a typo in their surname should not be asked for a password.
 *
 * Every expression this drives is a bare property, because the theme runs the
 * `@alpinejs/csp` build. See okf/decisions/csp-single-statement-expressions.
 */
import { readConfig } from '../util/config';

export interface AccountEditSeed {
    /** The address currently stored against the account. */
    originalEmail: string;
    /** Whether the password fields should start open (Magento's `?changepass=1`). */
    changePassword: boolean;
    /** The address to show, which differs from the stored one only after a failed post. */
    email?: string;
}

export interface AccountEdit extends AccountEditSeed {
    email: string;
    emailLocked: boolean;
    readonly emailChanged: boolean;
    readonly changeEmail: string;
    readonly needsCurrentPassword: boolean;
    init(): void;
}

/**
 * Compare addresses the way a shopper means them, not the way a string comparison does.
 *
 * Trimmed because a trailing space is not an edit, and lowercased because retyping the same
 * address with different capitalisation is not one either — Magento treats addresses
 * case-insensitively for sign-in and uniqueness, so demanding a password for that would be a
 * challenge with nothing behind it.
 *
 * @param email an address as typed
 * @returns the address in a form two of which are equal when they mean the same account
 */
function normalise(email: string): string {
    return email.trim().toLowerCase();
}

export default function accountEdit(): AccountEdit {
    return {
        email: '',
        originalEmail: '',
        changePassword: false,

        /**
         * The email input is rendered `readonly` and this unlocks it.
         *
         * Inverted on purpose. If Alpine never runs, nothing derives `change_email`, so an
         * edit would be discarded and reported as saved — the exact defect. A field that
         * cannot be typed into makes no promise it cannot keep, and the rest of the form
         * still saves.
         */
        emailLocked: false,

        init(this: AccountEdit & { $el: Element }): void {
            const seed = readConfig<Partial<AccountEditSeed>>(this.$el, {});

            this.originalEmail = seed.originalEmail ?? '';
            this.email = seed.email ?? this.originalEmail;
            this.changePassword = seed.changePassword ?? false;
        },

        get emailChanged(): boolean {
            const typed = normalise(this.email);

            return typed !== '' && typed !== normalise(this.originalEmail);
        },

        /**
         * The value of the hidden `change_email` input.
         *
         * An empty string rather than `'0'`: the controller asks `getParam('change_email')`,
         * which sees `''` as absent and `'0'` as present-but-false — and present is what it
         * branches on.
         */
        get changeEmail(): string {
            return this.emailChanged ? '1' : '';
        },

        get needsCurrentPassword(): boolean {
            return this.emailChanged || this.changePassword;
        },
    };
}
