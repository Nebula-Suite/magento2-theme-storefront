/**
 * The account form's half of Magento's email-change contract.
 *
 * `EditPost` restores the stored address whenever the post carries no `change_email`, then
 * saves everything else and reports success. So the flag is the whole defect: without it the
 * shopper is told their address changed when it did not. Every assertion here is about when
 * the flag is emitted and when the password challenge that has to accompany it appears,
 * because those two are what the controller actually branches on.
 *
 * The component is driven directly rather than through Alpine. What is under test is the
 * derivation, and Alpine's job — binding a getter to an attribute — is not this file's to
 * prove. The JSON island is real though: `init()` reads it, and a seed that does not arrive
 * is how the whole thing would silently compare against an empty string and demand a
 * password for every save.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import accountEdit, { AccountEdit } from '../../ts/components/account-edit';

const STORED = 'shopper@example.test';

/**
 * Build the component over a form carrying a seed island, and run init().
 *
 * @param seed what the server put in the island, or null for no island at all
 */
function mount(seed: Record<string, unknown> | null): AccountEdit {
    document.body.innerHTML = '<form></form>';
    const form = document.querySelector('form') as HTMLFormElement;

    if (seed) {
        const island = document.createElement('script');
        island.type = 'application/json';
        island.textContent = JSON.stringify(seed);
        form.appendChild(island);
    }

    const component = Object.assign(accountEdit(), { $el: form });
    component.init();

    return component;
}

let form: AccountEdit;

beforeEach(() => {
    form = mount({ originalEmail: STORED, changePassword: false });
});

describe('change_email, which is the flag the controller branches on', () => {
    it('is empty while the address is untouched', () => {
        expect(form.email).toBe(STORED);
        expect(form.changeEmail).toBe('');
    });

    it('becomes 1 as soon as the address differs', () => {
        form.email = 'new@example.test';

        expect(form.changeEmail).toBe('1');
    });

    it('is empty and not zero, because the controller asks whether the param is there', () => {
        // getParam('change_email') reads '' as absent and '0' as present. Present is the
        // branch that authenticates and takes the new address, so '0' would demand a
        // password on every profile save and '' is the only value that means "no change".
        expect(form.changeEmail).toBe('');
        expect(form.changeEmail).not.toBe('0');
    });

    it('goes back to empty when the shopper types the old address again', () => {
        form.email = 'new@example.test';
        form.email = STORED;

        expect(form.changeEmail).toBe('');
    });

    it('ignores surrounding whitespace, which is not an edit', () => {
        form.email = `  ${STORED}  `;

        expect(form.changeEmail).toBe('');
    });

    it('ignores a change of capitalisation, which Magento does not treat as a different account', () => {
        form.email = STORED.toUpperCase();

        expect(form.changeEmail).toBe('');
    });

    it('stays empty on an emptied field, so a cleared input cannot demand a password', () => {
        // Required, so the browser stops the post; if it ever did not, an empty address is
        // not a change worth challenging for and the controller would reject it anyway.
        form.email = '';

        expect(form.changeEmail).toBe('');
        expect(form.needsCurrentPassword).toBe(false);
    });
});

describe('the current-password challenge', () => {
    it('is absent on an ordinary profile save', () => {
        expect(form.needsCurrentPassword).toBe(false);
    });

    it('appears for an email change, because processChangeEmailRequest authenticates', () => {
        form.email = 'new@example.test';

        expect(form.needsCurrentPassword).toBe(true);
    });

    it('appears for a password change, which uses the same field', () => {
        form.changePassword = true;

        expect(form.needsCurrentPassword).toBe(true);
    });

    it('appears once for both at the same time', () => {
        form.email = 'new@example.test';
        form.changePassword = true;

        expect(form.needsCurrentPassword).toBe(true);
        expect(form.changeEmail).toBe('1');
    });

    it('goes away again when the email change is undone', () => {
        form.email = 'new@example.test';
        form.email = STORED;

        expect(form.needsCurrentPassword).toBe(false);
    });
});

describe('what the server seeds, and what happens without it', () => {
    it('starts the password fields open when Magento asked for them', () => {
        // customer/account/edit?changepass=1 sets this, and the block reports it.
        expect(mount({ originalEmail: STORED, changePassword: true }).changePassword).toBe(true);
    });

    it('compares against the stored address, not the one being shown', () => {
        // After a failed post the form re-renders with what the shopper typed. If that were
        // taken as the original, the address would read as unchanged, change_email would go
        // out empty, and the second attempt would silently discard the edit — the original
        // defect, reintroduced on exactly the path where somebody is already retrying.
        const retry = mount({ originalEmail: STORED, email: 'new@example.test', changePassword: false });

        expect(retry.email).toBe('new@example.test');
        expect(retry.changeEmail).toBe('1');
        expect(retry.needsCurrentPassword).toBe(true);
    });

    it('unlocks the email input, which the server renders readonly', () => {
        // Inverted deliberately. The flag is derived here, so a page where this never runs
        // must not offer an edit it cannot carry out.
        expect(form.emailLocked).toBe(false);
    });

    it('demands nothing when the island is missing, rather than everything', () => {
        // No island means no stored address to compare against. Treating the empty string as
        // the original would make every typed address a change and lock the form behind a
        // password challenge on a page that has no idea what the password is for.
        const orphan = mount(null);

        expect(orphan.email).toBe('');
        expect(orphan.changeEmail).toBe('');
        expect(orphan.needsCurrentPassword).toBe(false);
    });
});
