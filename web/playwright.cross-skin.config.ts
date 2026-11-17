import { defineConfig, devices } from '@playwright/test';
import { storeBaseUrl } from './tests/magento';

/**
 * Store-mutating suites: skin tokens, Nebula content and the Nebula menu. Separate from the
 * smoke config on purpose.
 *
 * They switch store configuration and flush the cache, so they need a Magento CLI as well as
 * a reachable store, must run serially, and are far slower than the smoke suite. Keeping them
 * out of `npm test` means the fast per-push check stays fast and these are opted into:
 * `npm run test:skins`, `test:nebula`, `test:nebula-menu`.
 */

/**
 * The store under test, in priority order:
 *
 *   1. `NFT_BASE_URL` — a remote store in CI, or any deliberate override.
 *   2. the base URL of whatever Magento install this checkout sits in.
 *
 * No literal fallback. A hostname committed here is one developer's machine, and every
 * other run points at it silently: the wrong store FAILS, where no store SKIPS, so the
 * failure arrives dressed as a bug in whatever the suite happened to assert first.
 * Leaving `baseURL` undefined makes a run with neither say so immediately.
 */
const BASE_URL = process.env.NFT_BASE_URL || storeBaseUrl() || undefined;

const CHROME = process.env.CHROME;

export default defineConfig({
  testDir: './tests/cross-skin',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 120_000,
  reporter: process.env.CI ? [['github'], ['list']] : [['list']],
  use: {
    baseURL: BASE_URL,
    ignoreHTTPSErrors: true,
    viewport: { width: 1280, height: 900 },
    // chrome-headless-shell stops painting after a cross-document view transition (an add to
    // cart or any link click); reduce turns off the @view-transition opt-in. Full Chrome is fine.
    contextOptions: { reducedMotion: 'reduce' },
    trace: 'retain-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        launchOptions: {
          ...(CHROME ? { executablePath: CHROME } : {}),
          args: ['--ignore-certificate-errors'],
        },
      },
    },
  ],
});
