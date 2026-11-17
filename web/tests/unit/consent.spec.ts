/**
 * Issue #55 (T-16): consent is a per-website claim, not a cookie's existence.
 * Magento stores a JSON map keyed by website id; `{}`, another website's
 * entry and malformed JSON must all read as "not consented here", and
 * accepting on one website must preserve valid entries for the others.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';

const COOKIE = 'user_allowed_save_cookie';

function clearCookie() {
    document.cookie = `${COOKIE}=; max-age=0; path=/`;
}

function setConsentCookie(value: string) {
    document.cookie = `${COOKIE}=${encodeURIComponent(value)}; path=/`;
}

/** Fresh module graph with an #nft-globals island for the given website. */
async function load(websiteId: number, restriction = true) {
    document.body.innerHTML = '';
    const island = document.createElement('script');
    island.id = 'nft-globals';
    island.type = 'application/json';
    island.textContent = JSON.stringify({ websiteId, cookieRestrictionMode: restriction });
    document.body.append(island);
    vi.resetModules();
    return await import('../../ts/util/storage');
}

afterEach(() => {
    clearCookie();
});

describe('storageAllowed / hasConsent (issue #55)', () => {
    it('missing cookie: not consented', async () => {
        const storage = await load(1);
        expect(storage.hasConsent()).toBe(false);
        expect(storage.storageAllowed()).toBe(false);
    });

    it('empty map: not consented', async () => {
        setConsentCookie('{}');
        const storage = await load(1);
        expect(storage.storageAllowed()).toBe(false);
    });

    it("another website's consent does not authorise this one", async () => {
        setConsentCookie('{"1":1}');
        const storage = await load(2);
        expect(storage.storageAllowed()).toBe(false);
    });

    it('malformed JSON: not consented', async () => {
        setConsentCookie('not json at all');
        const storage = await load(1);
        expect(storage.consentMap()).toBeNull();
        expect(storage.storageAllowed()).toBe(false);
    });

    it('an array is not a consent map', async () => {
        setConsentCookie('[1]');
        const storage = await load(1);
        expect(storage.storageAllowed()).toBe(false);
    });

    it('valid entry for the current website consents (numeric and string)', async () => {
        setConsentCookie('{"2":1}');
        let storage = await load(2);
        expect(storage.storageAllowed()).toBe(true);

        setConsentCookie('{"2":"1"}');
        storage = await load(2);
        expect(storage.storageAllowed()).toBe(true);
    });

    it('restriction mode off: always allowed, cookie irrelevant', async () => {
        const storage = await load(2, false);
        expect(storage.storageAllowed()).toBe(true);
    });
});

describe('cookie notice (issue #55)', () => {
    async function notice(websiteId: number, cookieValue: string) {
        document.body.innerHTML = '';
        const island = document.createElement('script');
        island.id = 'nft-globals';
        island.type = 'application/json';
        island.textContent = JSON.stringify({ websiteId, cookieRestrictionMode: true });
        document.body.append(island);

        const el = document.createElement('div');
        el.setAttribute('data-nft-cookie-notice', '');
        el.hidden = true;
        el.dataset.cookieValue = cookieValue;
        el.dataset.cookieLifetime = '3600';
        const btn = document.createElement('button');
        btn.setAttribute('data-nft-cookie-allow', '');
        el.append(btn);
        document.body.append(el);

        vi.resetModules();
        const init = (await import('../../ts/cookie-notice')).default;
        init();
        return { el, btn };
    }

    function cookieMap() {
        const raw = document.cookie.split('; ').find((c) => c.startsWith(COOKIE + '='));
        return raw ? JSON.parse(decodeURIComponent(raw.split('=').slice(1).join('='))) : null;
    }

    it("reveals the banner when the cookie holds only another website's consent", async () => {
        setConsentCookie('{"1":1}');
        const { el } = await notice(2, '{"2":1}');
        expect(el.hidden).toBe(false);
        expect(document.body.contains(el)).toBe(true);
    });

    it('removes the banner when this website already consented', async () => {
        setConsentCookie('{"2":1}');
        const { el } = await notice(2, '{"2":1}');
        expect(document.body.contains(el)).toBe(false);
    });

    it("accepting merges into the map and preserves the other website's entry", async () => {
        setConsentCookie('{"1":1}');
        const { btn } = await notice(2, '{"2":1}');
        btn.click();
        expect(cookieMap()).toEqual({ '1': 1, '2': 1 });
    });

    it('accepting over a malformed cookie writes a clean current-site map', async () => {
        setConsentCookie('garbage');
        const { btn } = await notice(2, '{"2":1}');
        btn.click();
        expect(cookieMap()).toEqual({ '2': 1 });
    });

    it('a malformed server value falls back to the island website id', async () => {
        const { btn } = await notice(3, '{oops');
        btn.click();
        expect(cookieMap()).toEqual({ '3': 1 });
    });

    it('acceptance dispatches nft-consent-granted and unlocks storage', async () => {
        const events: string[] = [];
        window.addEventListener('nft-consent-granted', () => events.push('granted'), { once: true });
        const { btn } = await notice(2, '{"2":1}');
        const storage = await import('../../ts/util/storage');
        expect(storage.storageAllowed()).toBe(false);
        btn.click();
        expect(events).toEqual(['granted']);
        expect(storage.storageAllowed()).toBe(true);
    });
});
