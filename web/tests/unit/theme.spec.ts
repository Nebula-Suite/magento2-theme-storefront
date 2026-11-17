/**
 * Colour-mode toggle: reflects the class the no-flash head setter applied,
 * flips it, and persists through the consent-gated storage helper — the
 * toggle keeps working for the session even when persistence is refused.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const STORAGE_KEY = 'nft-color-mode';

/** Set the #nft-globals island and import a fresh theme() over it. */
async function load(globalsJson: Record<string, unknown> = {}) {
    document.body.innerHTML = '';
    const island = document.createElement('script');
    island.id = 'nft-globals';
    island.type = 'application/json';
    island.textContent = JSON.stringify(globalsJson);
    document.body.append(island);

    // The storage gate memoises globals(), so each test needs a fresh graph.
    vi.resetModules();
    const theme = (await import('../../ts/components/theme')).default;
    const component = theme() as any;
    component.init();
    return component;
}

beforeEach(() => {
    localStorage.clear();
    document.documentElement.classList.remove('dark');
});

afterEach(() => {
    document.documentElement.classList.remove('dark');
});

describe('init', () => {
    it('reflects the pre-paint dark class', async () => {
        document.documentElement.classList.add('dark');
        const c = await load();
        expect(c.dark).toBe(true);
    });

    it('defaults to light without the class', async () => {
        const c = await load();
        expect(c.dark).toBe(false);
    });
});

describe('toggle', () => {
    it('flips the html class and persists the choice', async () => {
        const c = await load();
        c.toggle();
        expect(c.dark).toBe(true);
        expect(document.documentElement.classList.contains('dark')).toBe(true);
        expect(localStorage.getItem(STORAGE_KEY)).toBe('dark');

        c.toggle();
        expect(document.documentElement.classList.contains('dark')).toBe(false);
        expect(localStorage.getItem(STORAGE_KEY)).toBe('light');
    });

    it('still toggles for the session when storage is consent-gated', async () => {
        const c = await load({ cookieRestrictionMode: true, websiteId: 1 });
        c.toggle();
        expect(c.dark).toBe(true);
        expect(document.documentElement.classList.contains('dark')).toBe(true);
        expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
    });
});
