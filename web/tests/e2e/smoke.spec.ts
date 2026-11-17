import type { Page } from '@playwright/test';

import { test, expect, readNftState } from './fixtures';

/**
 * Smoke suite: the storefront's most critical pages must boot the Alpine (CSP
 * build) runtime with a strict, eval-free `script-src` — zero script-src CSP
 * violations and zero uncaught page errors. This is the regression control for
 * the WS1 Vite migration + WS2 CSP hardening.
 *
 * Deeper flows (add-to-cart/minicart, native place-order, multishipping A–D,
 * auth + reconcileAuth, compare/recently-viewed, reCAPTCHA) are follow-up WS3
 * phases layered on this same fixture.
 */
const PAGES = [
  { name: 'home', path: '/' },
  { name: 'pdp', path: '/voyage-yoga-bag.html' },
  { name: 'search', path: '/catalogsearch/result/?q=bag' },
] as const;

/**
 * Markers that only exist in Magento's stock layout. The theme strips module layout
 * through the base layout reset and re-adds only what it needs, so any of these on a
 * page means the reset did not apply and the storefront is rendering two shells: stock
 * chrome above and below the theme's own.
 *
 * This is not hypothetical. On 2026-08-13 the storefront was seen in exactly that state
 * — stock header links, the cookie notice and Magento's copyright bracketing a correctly
 * rendered NFT page — and no gate noticed. Cross-skin parity cannot: it compares two
 * skins on one install, so a doubled shell appears in both and passes. Only an absolute
 * assertion catches it, which is what this is.
 */
const STOCK_MARKERS = [
  'Toggle Nav',
  'My Wish List',
  'Search entire store here',
  'Compare Products',
  '2013-present Magento',
] as const;

/**
 * The store under test is actually running THIS theme.
 *
 * Every assertion below is written as an ABSENCE — no stock markers, no CSP violations, no page
 * errors — and an absence is true of any theme that is not Luma. Measured 2026-08-18: this suite
 * passed 6/6 against a store serving **Hyvä**, with all four Siteation storefront modules
 * disabled. Hyvä has no Luma markers and boots Alpine too, so nothing here could tell the
 * difference, and "the regression control for the WS1 Vite migration and WS2 CSP hardening" was
 * reporting green about a theme it was not looking at.
 *
 * Magento serves static assets from `static/version…/frontend/<Vendor>/<theme>/`, which is the
 * cheapest positive identity the DOM carries. Checked in `beforeEach` rather than as its own test
 * so that a wrong store fails EVERY test in the file: one red test beside six green ones is read
 * as one broken check, which is the opposite of what this means.
 *
 * The verdict is cached across tests — the theme cannot change mid-run, and paying for a
 * navigation per test to re-learn it would make the fast suite slow for nothing.
 */
/**
 * Which theme identity the store is expected to serve. Overridable so the suite can exercise a
 * CHILD of NFT (T-06): `SMOKE_THEME=Nebula/NftChild npm run test:e2e` runs the same
 * absolute assertions — one shell, no stock markers — against a store on the child-theme
 * fixture, which is exactly where the doubled shell historically reappeared.
 */
const NFT_THEME = process.env.SMOKE_THEME || 'Nebula/Nft';
let themesSeen: string[] | null = null;

async function themesOf(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const paths = new Set<string>();
    for (const el of Array.from(document.querySelectorAll('[src], [href]'))) {
      const url = el.getAttribute('src') ?? el.getAttribute('href') ?? '';
      const match = url.match(/\/static\/(?:version\d+\/)?frontend\/([^/]+\/[^/]+)\//);
      if (match) paths.add(match[1]);
    }
    return [...paths];
  });
}

test.beforeEach(async ({ page }) => {
  if (themesSeen === null) {
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    themesSeen = await themesOf(page);
  }

  expect(
    themesSeen,
    'no Magento static asset path in the page — it did not render, or this is not a Magento store'
  ).not.toHaveLength(0);
  expect(
    themesSeen,
    `this store is serving ${themesSeen.join(', ')}, not ${NFT_THEME}. Every assertion in this ` +
      `suite is about an ABSENCE and would pass against any non-Luma theme, so the whole file is ` +
      `failed rather than allowed to report green about the wrong store.`
  ).toContain(NFT_THEME);
});

for (const p of PAGES) {
  test(`${p.name} renders one shell, not two`, async ({ page }) => {
    await page.goto(p.path, { waitUntil: 'domcontentloaded' });

    const found = await page.evaluate(
      (markers) => {
        const text = document.body.innerText;
        return {
          stock: markers.filter((m) => text.includes(m)),
          headers: document.querySelectorAll('header').length,
          footers: document.querySelectorAll('footer').length,
        };
      },
      [...STOCK_MARKERS]
    );

    expect(
      found.stock,
      `stock layout leaked through the base layout reset: ${found.stock.join(', ')}`
    ).toHaveLength(0);
    expect(found.headers, 'the theme should own exactly one <header>').toBe(1);
    expect(found.footers, 'the theme should own exactly one <footer>').toBe(1);
  });

  test(`${p.name} boots Alpine with a strict script-src`, async ({ page, pageErrors }) => {
    await page.goto(p.path, { waitUntil: 'domcontentloaded' });

    // Alpine.start() fires on DOMContentLoaded; wait until at least one
    // [x-data] root is actually initialized rather than a fixed sleep.
    await expect
      .poll(async () => (await readNftState(page)).xdataInited, { timeout: 10_000 })
      .toBeGreaterThan(0);

    const state = await readNftState(page);

    expect(state.alpine, 'Alpine global should be present').toBe(true);
    expect(
      state.scriptCsp,
      `script-src CSP violations: ${JSON.stringify(state.scriptCsp)}`
    ).toHaveLength(0);
    expect(pageErrors, `uncaught page errors: ${JSON.stringify(pageErrors)}`).toHaveLength(0);
  });
}
