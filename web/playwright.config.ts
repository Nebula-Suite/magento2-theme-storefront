import { defineConfig, devices } from '@playwright/test';
import { storeBaseUrl } from './tests/magento';

/**
 * NFT theme e2e config.
 *
 * The suite drives the live storefront (Valet, self-signed cert), so it needs
 * `ignoreHTTPSErrors` + `--ignore-certificate-errors`. Point `CHROME` at a cached
 * Chrome-for-Testing binary to skip `npx playwright install` (see the
 * `nft-browser-verification` workflow); unset it in CI to use Playwright's bundled
 * browser. The store is discovered from the install this checkout sits in; override it
 * with `NFT_BASE_URL`.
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
  testDir: './tests/e2e',
  globalSetup: './tests/e2e/gallery-seed.setup.ts',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : [['list']],
  use: {
    baseURL: BASE_URL,
    ignoreHTTPSErrors: true,
    trace: 'on-first-retry',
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
