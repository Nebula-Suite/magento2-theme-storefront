# NFT theme e2e (Playwright)

Smoke suite that drives the **live storefront** and asserts the WS1/WS2 control:
the critical pages boot the Alpine (CSP build) runtime with a strict, eval-free
`script-src` — **zero script-src CSP violations** and **zero uncaught page errors**.

## Run

```bash
# Local (Valet, self-signed cert): reuse a cached Chrome-for-Testing binary
export CHROME="$HOME/Library/Caches/ms-playwright/chromium-1208/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing"
npm test                      # runs against https://shop.test
NFT_BASE_URL=https://other.test npm test
npm run test:ui               # interactive UI mode
```

- **`CHROME`** — path to a Chrome/Chromium binary. Set it to skip `npx playwright
  install`; unset it in CI to use Playwright's bundled browser.
- **`NFT_BASE_URL`** — target store (default `https://shop.test`).
- Self-signed certs are handled via `ignoreHTTPSErrors` + `--ignore-certificate-errors`.

## Layout

- `fixtures.ts` — extends `page` with a `securitypolicyviolation` collector (installed
  before first paint), a `pageErrors` fixture, and `readNftState(page)`.
- `smoke.spec.ts` — home / PDP / search boot checks.

Deeper flows (add-to-cart/minicart, native place-order, multishipping A–D, auth +
`reconcileAuth`, compare/recently-viewed, reCAPTCHA) are follow-up WS3 phases built on
the same fixture.
