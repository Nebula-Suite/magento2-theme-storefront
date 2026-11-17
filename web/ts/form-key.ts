/**
 * NFT form key provider (S-20).
 *
 * Replaces Magento's Magento_PageCache/js/form-key-provider. With full page
 * cache on, the form_key baked into cached HTML does not match the visitor's
 * session. Magento's RegisterFormKeyFromCookie plugin reads the 'form_key'
 * cookie server side and registers it as the session form key. So we ensure the
 * cookie exists and copy its value into every input[name="form_key"]. The posted
 * key then matches the session key.
 */
const COOKIE = 'form_key';
const KEY_LENGTH = 16;
const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';

function readCookie(name: string): string | null {
    const match = document.cookie.match(new RegExp('(?:^|; )' + name + '=([^;]*)'));
    return match ? decodeURIComponent(match[1]) : null;
}

function randomKey(): string {
    const values = new Uint32Array(KEY_LENGTH);
    crypto.getRandomValues(values);
    let key = '';
    for (let i = 0; i < KEY_LENGTH; i++) {
        key += ALPHABET[values[i] % ALPHABET.length];
    }
    return key;
}

export default function initFormKey(): void {
    let key = readCookie(COOKIE);
    if (!key) {
        key = randomKey();
        document.cookie = COOKIE + '=' + key + '; path=/; samesite=lax';
    }
    document.querySelectorAll<HTMLInputElement>('input[name="form_key"]').forEach((input) => {
        input.value = key as string;
    });
}
