import { defineConfig, devices } from '@playwright/test';
import { storeBaseUrl } from './tests/magento';

/**
 * Accessibility gate (issue #76) — axe-core WCAG 2.2 AA sweep plus keyboard
 * traversal, separate from the smoke config on purpose.
 *
 * It needs a reachable store (read-only: no config switching, no cache flush,
 * unlike the cross-skin suite), so it is store-gated and opted into via
 * `npm run test:a11y`. Dark mode is forced per context through the
 * `nft-color-mode` storage key, which the no-flash head setter reads before
 * paint — no store mutation involved.
 */

/**
 * The store under test, in priority order:
 *
 *   1. `NFT_BASE_URL` — a remote store in CI, or any deliberate override.
 *   2. the base URL of whatever Magento install this checkout sits in.
 *
 * No literal fallback: a hostname committed here is one developer's machine
 * (see the smoke config for the full reasoning).
 */
const BASE_URL = process.env.NFT_BASE_URL || storeBaseUrl() || undefined;

const CHROME = process.env.CHROME;

export default defineConfig({
  testDir: './tests/a11y',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: 0,
  timeout: 60_000,
  reporter: process.env.CI ? [['github'], ['list']] : [['list']],
  use: {
    baseURL: BASE_URL,
    ignoreHTTPSErrors: true,
    viewport: { width: 1280, height: 900 },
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
