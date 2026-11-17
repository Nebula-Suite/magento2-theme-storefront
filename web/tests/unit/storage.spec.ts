/**
 * Consent-aware storage (M3 / issue #55): the consent-cookie parser tolerates
 * malformed values, consent is per-website (a shared cookie domain may carry
 * another website's id), writes are gated by cookieRestrictionMode, and
 * onConsent defers until the consent event.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const CONSENT_COOKIE = 'user_allowed_save_cookie';

function setConsentCookie(value: string) {
    document.cookie = `${CONSENT_COOKIE}=${encodeURIComponent(value)}`;
}

function clearConsentCookie() {
    document.cookie = `${CONSENT_COOKIE}=; expires=Thu, 01 Jan 1970 00:00:00 GMT`;
}

/** Set the #nft-globals island and import a fresh storage module. */
async function load(globalsJson: Record<string, unknown> = {}) {
    document.body.innerHTML = '';
    const island = document.createElement('script');
    island.id = 'nft-globals';
    island.type = 'application/json';
    island.textContent = JSON.stringify(globalsJson);
    document.body.append(island);

    // globals() memoises the island, so each test needs a fresh module graph.
    vi.resetModules();
    return import('../../ts/util/storage');
}

beforeEach(() => {
    clearConsentCookie();
    localStorage.clear();
});

afterEach(() => {
    vi.restoreAllMocks();
});

describe('consentMap', () => {
    it('is null when the cookie is absent', async () => {
        const storage = await load();
        expect(storage.consentMap()).toBeNull();
    });

    it('parses the Magento website-id map', async () => {
        setConsentCookie('{"1":1,"2":"1"}');
        const storage = await load();
        expect(storage.consentMap()).toEqual({ 1: 1, 2: '1' });
    });

    it('is null on malformed JSON', async () => {
        setConsentCookie('not-json');
        const storage = await load();
        expect(storage.consentMap()).toBeNull();
    });

    it('is null when the cookie holds an array', async () => {
        setConsentCookie('[1]');
        const storage = await load();
        expect(storage.consentMap()).toBeNull();
    });

    it('is null when the cookie holds a scalar', async () => {
        setConsentCookie('"1"');
        const storage = await load();
        expect(storage.consentMap()).toBeNull();
    });
});

describe('hasConsent', () => {
    it('is true when this website consented with a numeric 1', async () => {
        setConsentCookie('{"2":1}');
        const storage = await load({ websiteId: 2 });
        expect(storage.hasConsent()).toBe(true);
    });

    it('is true when this website consented with a string "1"', async () => {
        setConsentCookie('{"2":"1"}');
        const storage = await load({ websiteId: 2 });
        expect(storage.hasConsent()).toBe(true);
    });

    it('is false when only another website consented', async () => {
        setConsentCookie('{"1":1}');
        const storage = await load({ websiteId: 2 });
        expect(storage.hasConsent()).toBe(false);
    });

    it('is false on an empty map (a dismissal, not consent)', async () => {
        setConsentCookie('{}');
        const storage = await load({ websiteId: 2 });
        expect(storage.hasConsent()).toBe(false);
    });

    it('is false when the cookie is absent', async () => {
        const storage = await load({ websiteId: 2 });
        expect(storage.hasConsent()).toBe(false);
    });
});

describe('storageAllowed', () => {
    it('is true without consent when restriction mode is off', async () => {
        const storage = await load({ cookieRestrictionMode: false });
        expect(storage.storageAllowed()).toBe(true);
    });

    it('is false without consent when restriction mode is on', async () => {
        const storage = await load({ cookieRestrictionMode: true, websiteId: 1 });
        expect(storage.storageAllowed()).toBe(false);
    });

    it('is true with consent when restriction mode is on', async () => {
        setConsentCookie('{"1":1}');
        const storage = await load({ cookieRestrictionMode: true, websiteId: 1 });
        expect(storage.storageAllowed()).toBe(true);
    });
});

describe('setItem / getItem / removeItem', () => {
    it('writes when storage is allowed', async () => {
        const storage = await load();
        storage.setItem('k', 'v');
        expect(localStorage.getItem('k')).toBe('v');
    });

    it('does not write when consent is missing under restriction mode', async () => {
        const storage = await load({ cookieRestrictionMode: true, websiteId: 1 });
        storage.setItem('k', 'v');
        expect(localStorage.getItem('k')).toBeNull();
    });

    it('swallows a throwing localStorage.setItem (private mode / full)', async () => {
        const storage = await load();
        vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
            throw new DOMException('QuotaExceededError');
        });
        expect(() => storage.setItem('k', 'v')).not.toThrow();
    });

    it('reads without gating', async () => {
        localStorage.setItem('k', 'v');
        const storage = await load({ cookieRestrictionMode: true, websiteId: 1 });
        expect(storage.getItem('k')).toBe('v');
    });

    it('returns null when localStorage.getItem throws', async () => {
        const storage = await load();
        vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
            throw new DOMException('SecurityError');
        });
        expect(storage.getItem('k')).toBeNull();
    });

    it('removes, and swallows a throwing removeItem', async () => {
        localStorage.setItem('k', 'v');
        const storage = await load();
        storage.removeItem('k');
        expect(localStorage.getItem('k')).toBeNull();

        vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => {
            throw new DOMException('SecurityError');
        });
        expect(() => storage.removeItem('k')).not.toThrow();
    });
});

describe('onConsent', () => {
    it('runs the callback immediately when storage is allowed', async () => {
        const storage = await load();
        const cb = vi.fn();
        storage.onConsent(cb);
        expect(cb).toHaveBeenCalledTimes(1);
    });

    it('defers until nft-consent-granted, and runs once', async () => {
        const storage = await load({ cookieRestrictionMode: true, websiteId: 1 });
        const cb = vi.fn();
        storage.onConsent(cb);
        expect(cb).not.toHaveBeenCalled();

        window.dispatchEvent(new CustomEvent('nft-consent-granted'));
        expect(cb).toHaveBeenCalledTimes(1);

        window.dispatchEvent(new CustomEvent('nft-consent-granted'));
        expect(cb).toHaveBeenCalledTimes(1);
    });
});

/**
 * Categories (Siteation/nebula-frontend#952): with a consent module exposing
 * window.nebulaConsent, non-necessary categories follow its choices; without
 * one, every category falls back to the single gate exactly as before.
 */
describe('consent categories', () => {
    type Choices = { preferences: boolean; statistics: boolean; marketing: boolean };
    const DENIED: Choices = { preferences: false, statistics: false, marketing: false };

    function installModule(choices: Choices) {
        let current = { ...choices };
        window.nebulaConsent = { choices: () => ({ ...current }) };
        return (next: Choices) => {
            current = { ...next };
            window.dispatchEvent(new CustomEvent('nft-consent-granted'));
        };
    }

    afterEach(() => {
        delete window.nebulaConsent;
    });

    describe('without a consent module', () => {
        it('allows every category when restriction mode is off', async () => {
            const storage = await load({ cookieRestrictionMode: false });
            for (const c of ['necessary', 'preferences', 'statistics', 'marketing'] as const) {
                expect(storage.storageAllowed(c)).toBe(true);
            }
        });

        it('gates every category on the Magento cookie when restriction mode is on', async () => {
            const storage = await load({ cookieRestrictionMode: true, websiteId: 1 });
            expect(storage.storageAllowed('preferences')).toBe(false);
            setConsentCookie('{"1":1}');
            expect(storage.storageAllowed('preferences')).toBe(true);
            expect(storage.storageAllowed('marketing')).toBe(true);
        });
    });

    describe('with a consent module', () => {
        it('denies non-necessary categories until the visitor allows them, even with restriction mode off', async () => {
            const storage = await load({ cookieRestrictionMode: false });
            installModule(DENIED);
            expect(storage.storageAllowed('necessary')).toBe(true);
            expect(storage.storageAllowed('preferences')).toBe(false);
            expect(storage.storageAllowed('statistics')).toBe(false);
            expect(storage.storageAllowed('marketing')).toBe(false);
        });

        it('allows exactly the categories the visitor chose', async () => {
            const storage = await load({ cookieRestrictionMode: true, websiteId: 1 });
            setConsentCookie('{"1":1}');
            installModule({ preferences: true, statistics: false, marketing: false });
            expect(storage.storageAllowed('preferences')).toBe(true);
            expect(storage.storageAllowed('statistics')).toBe(false);
            expect(storage.storageAllowed('marketing')).toBe(false);
        });

        it('keeps necessary on the Magento cookie gate', async () => {
            const storage = await load({ cookieRestrictionMode: true, websiteId: 1 });
            installModule({ preferences: true, statistics: true, marketing: true });
            expect(storage.storageAllowed()).toBe(false);
            setConsentCookie('{"1":1}');
            expect(storage.storageAllowed()).toBe(true);
        });

        it('denies when the module throws', async () => {
            const storage = await load();
            window.nebulaConsent = {
                choices: () => {
                    throw new Error('broken');
                },
            };
            expect(storage.storageAllowed('preferences')).toBe(false);
        });

        it('setItem writes a preference only once it is allowed', async () => {
            const storage = await load();
            installModule(DENIED);
            storage.setItem('nft-color-mode', 'dark', 'preferences');
            expect(localStorage.getItem('nft-color-mode')).toBeNull();

            installModule({ preferences: true, statistics: false, marketing: false });
            storage.setItem('nft-color-mode', 'dark', 'preferences');
            expect(localStorage.getItem('nft-color-mode')).toBe('dark');
        });

        it('onConsent waits past a refusal for a save that allows its category', async () => {
            const storage = await load();
            const change = installModule(DENIED);
            const cb = vi.fn();
            storage.onConsent(cb, 'preferences');
            expect(cb).not.toHaveBeenCalled();

            change(DENIED);
            expect(cb).not.toHaveBeenCalled();

            change({ preferences: true, statistics: false, marketing: false });
            expect(cb).toHaveBeenCalledTimes(1);

            change({ preferences: true, statistics: true, marketing: true });
            expect(cb).toHaveBeenCalledTimes(1);
        });
    });
});
