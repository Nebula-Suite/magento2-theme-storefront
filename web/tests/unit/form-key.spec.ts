/**
 * Form key provider (S-20): under full-page cache the baked-in form_key is
 * stale, so the cookie value (minted client-side if absent) is copied into
 * every form_key input — the server registers the cookie's key as the
 * session key.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import initFormKey from '../../ts/form-key';

function cookieValue(): string | null {
    const match = document.cookie.match(/(?:^|; )form_key=([^;]*)/);
    return match ? match[1] : null;
}

const inputs = () =>
    Array.from(document.querySelectorAll<HTMLInputElement>('input[name="form_key"]'));

beforeEach(() => {
    document.cookie = 'form_key=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT';
    document.body.innerHTML = `
        <form><input type="hidden" name="form_key" value="stale1"></form>
        <form><input type="hidden" name="form_key" value="stale2"></form>
        <form><input type="hidden" name="other_field" value="untouched"></form>`;
});

describe('with an existing cookie', () => {
    it('copies the cookie key into every form_key input', () => {
        document.cookie = 'form_key=CookieKey12345678';
        initFormKey();
        expect(inputs().map((i) => i.value))
            .toEqual(['CookieKey12345678', 'CookieKey12345678']);
        expect(document.querySelector<HTMLInputElement>('input[name="other_field"]')?.value)
            .toBe('untouched');
    });
});

describe('without a cookie', () => {
    it('mints a 16-character key, sets the cookie, and fills the inputs', () => {
        initFormKey();
        const key = cookieValue();
        expect(key).toMatch(/^[A-Za-z0-9]{16}$/);
        expect(inputs().map((i) => i.value)).toEqual([key, key]);
    });

    it('mints a fresh key per visitor', () => {
        initFormKey();
        const first = cookieValue();
        document.cookie = 'form_key=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT';
        initFormKey();
        expect(cookieValue()).not.toBe(first);
    });
});
