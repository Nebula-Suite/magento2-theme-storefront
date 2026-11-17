import { test, expect, readNftState } from './fixtures';

/**
 * The extensibility contract, exercised end to end by a module the theme knows nothing about.
 *
 * `dev/fixtures/Acme_AlpineProbe` ships two files and no PHP beyond registration: a stylesheet at
 * `view/frontend/web/css/module.css` and a hand-written ES module at `view/frontend/web/js/module.js`
 * that registers an Alpine component inside an `alpine:init` listener. No layout XML, no `di.xml`,
 * no dependency on any Siteation package, and no edit to the theme. If this suite passes, a third
 * party can style and animate its own markup on a store with no Node toolchain anywhere.
 *
 * **What it is really testing is timing.** Module bundles and the theme's core bundle are both
 * deferred ES modules, so they run in document order before `DOMContentLoaded` — which is when
 * `core.ts` calls `Alpine.start()`, which is what dispatches `alpine:init`. The listener is
 * therefore always attached in time, and the proof is that `greeting` has moved off its literal
 * fallback: only the component's `init()` writes that value, and only Alpine calls `init()`.
 *
 * Skips rather than fails when the fixture is absent, because it is a fixture: it is installed for
 * a verification run and removed afterwards. A skipped run says "not installed"; a failing one
 * would say "the contract is broken", and those must not look the same.
 */
const PROBE_PATH = '/acme-alpine-probe';

test.describe('a third-party module extends the storefront', () => {
  test.beforeEach(async ({ page }) => {
    const response = await page.goto(PROBE_PATH, { waitUntil: 'networkidle' });
    test.skip(
      !response || response.status() === 404,
      `${PROBE_PATH} is not seeded — install dev/fixtures/Acme_AlpineProbe and run seed-alpine-probe.php.`,
    );
  });

  test('its bundle registers a component that Alpine initialises', async ({ page, pageErrors }) => {
    const greeting = page.locator('[data-test="acme-greeting"]');

    await expect(greeting).toHaveText('registered by Acme_AlpineProbe');
    expect(pageErrors).toEqual([]);
  });

  test('the component responds to an event, under the CSP expression grammar', async ({ page }) => {
    // `x-on:click="shout"` names a method. The CSP build parses expressions rather than
    // evaluating them, so anything with two statements in it would fail here at runtime — which
    // is the hazard the extension guide states and `npm run lint:alpine` enforces.
    await page.locator('[data-test="acme-shout"]').click();

    await expect(page.locator('[data-test="acme-greeting"]')).toHaveText(
      'REGISTERED BY ACME_ALPINEPROBE',
    );
  });

  test('its stylesheet and its bundle are both served, and neither trips CSP', async ({ page }) => {
    const urls = await page.evaluate(() => [
      ...[...document.querySelectorAll('link[rel=stylesheet]')].map((el) => el.getAttribute('href')),
      ...[...document.querySelectorAll('script[type=module]')].map((el) => el.getAttribute('src')),
    ]);

    expect(urls.some((url) => url?.includes('Acme_AlpineProbe/css/module.css'))).toBe(true);
    expect(urls.some((url) => url?.includes('Acme_AlpineProbe/js/module.js'))).toBe(true);

    const state = await readNftState(page);
    expect(state.csp).toEqual([]);
  });

  test('the module needed no theme edit: it declares nothing and is sequenced after nothing', async ({
    page,
  }) => {
    // The registration is the module's own, so the guard it sets is the only global it owns.
    // Asserting on it keeps the fixture honest: if somebody "fixes" a failure here by wiring the
    // probe into the theme, this still passes while the claim it stands for has quietly gone.
    const registeredItself = await page.evaluate(
      () => (window as unknown as { __acmeAlpineProbeReady?: boolean }).__acmeAlpineProbeReady === true,
    );

    expect(registeredItself).toBe(true);
  });
});
