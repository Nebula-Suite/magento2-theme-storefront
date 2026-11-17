# Remaining parity — report & plan

_Written 2026-07-12, after M5 5a (native checkout) landed. Source of truth for status is
[`index.md`](index.md); this file reports what's left of the 89 frontend modules and plans the
next working day._

## The honest picture

Of the **89 frontend modules**, the storefront is **functionally at parity**. What remains is a
short, well-understood tail — not 40 modules of work.

| Bucket | Count | Remaining effort |
|---|:---:|---|
| **Done** | 47 | — (native surfaces incl. M5 5a checkout) |
| **Verify-only ✓** | 23 | none (asserted done; spot-check when touched) |
| **N/A** | 4 | none (PageBuilder out of scope; Swagger ×3 dev) |
| **Backlog (sample-data)** | 2 | small — Weee, MSI stockQty |
| **M5 5b (checkout add-ons)** | 13 | mixed — some buildable now, most gateway-dependent |

So "full parity" ≈ **the sample-data backlog + a handful of M5 5b items + polish**. The rest is either
done or genuinely not-applicable.

## What's actually left, by buildability

### A. Buildable now (no external dependency) — **tomorrow**

1. **`ReCaptchaCheckout` (+ `ReCaptchaCheckoutSalesRule`)** — wire NFT's existing reCAPTCHA v3
   integration (`ViewModel\ReCaptcha` + `recaptcha-field.phtml`) into the native place-order form.
   Small; no external dep beyond keys. Closes the last checkout-security gap.
2. **`Magento_Weee` — FPT display** — enable a Weee attribute + sample data, render Fixed Product Tax
   in the cart line items, PDP price and the checkout/summary totals. Small–medium.
3. **`InventoryConfigurableProductFrontendUi` — MSI salable-qty** — enable MSI sample data, render the
   "only N left" salable qty on configurable PDPs (NFT already renders CatalogInventory stockqty).
   Small.
4. ~~**`Magento_Reports` — recently-compared widget**~~ — **DONE 2026-07-12** (Set 4 below).
5. **Checkout polish** (native checkout, not a module): logged-in **address-book prefill** (the form is
   blank for customers now) and **in-checkout coupon** (needs a small `nft/checkout/coupon` JSON
   endpoint; the cart already has coupon). Medium. Also tidy the unused step-3 "Review" indicator.

### B. Gateway / credential dependent — needs a real gateway or config to build+verify

6. **PayPal / SDK payments** — `Paypal`, `PaymentServicesPaypal`, `PaypalCaptcha`, `CardinalCommerce`
   (3DS), plus Stripe/Adyen in-page fields if used: an **embedded-JS mount point** in the payment step
   + a **CSP `script-src` whitelist** entry. Requires the gateway module installed to test.
7. **`Magento_Vault`** — saved-cards surface (account + reuse at checkout). Needs a tokenizing gateway.
8. **`InstantPurchase`** — one-click buy; depends on Vault.
9. **Live carriers** `Dhl`/`Fedex`/`Ups`/`Usps` — already render through the generic shipping path;
   **verify-only** once API credentials are configured (no code).
10. **`InventoryInStorePickupFrontend`/`…Sales`** — pickup-in-store checkout option; needs MSI pickup
    source config + a pickup step. Medium.
11. **`Magento_Multishipping`** — ship-to-multiple-addresses. Distinct multi-address flow, **large and
    rarely used** — lowest priority; consider leaving as a legacy-fallback or explicit non-goal.

### C. Cross-cutting (not a module)

12. **CSP enforce flip** — add the analytics `script-src` whitelist (from the 2026-07-11 verify pass),
    confirm checkout is clean under enforce, then flip `csp/mode/storefront/report_only=0` after a
    staging pass. Gated on A.1/A.6 (checkout security + any SDK).

## Decisions (answered 2026-07-12)

- **(a) Reports recently-compared widget — YES**, build it (Set 4).
- **(b) Payment gateway — Mollie.** First 5b target: install Mollie (sandbox), build+verify the
  redirect payment path end-to-end via the redirect map.
- **(c) Multishipping — IN SCOPE.** Full parity = every Magento feature, so the multi-address flow
  is a goal (large; schedule after the buildable-now sets and the Mollie gateway path).
- **(d) CSP enforce flip — GREEN-LIT.** Add the analytics `script-src` whitelist, confirm checkout is
  clean under enforce, then flip after a staging pass.

## Working order

Branch-per-set, verify in-browser, no-legacy canary, update this file + `index.md`.

1. ~~**Set 1 — checkout reCAPTCHA**~~ — **DONE 2026-07-12** (`feat/nft-checkout-recaptcha`).
   `ReCaptchaCheckout` wired: `Model\Checkout\ReCaptchaValidator` (self-suppressing, fails closed)
   validates the `place_order` token in `PaymentInformation`; `nftCheckout.placeOrder()` mints a v3
   token (reused `getToken` from `recaptcha.ts`, 15s timeout) and posts `g-recaptcha-response`; privacy
   notice on the payment step. Verified: OFF → checkout works; ON → order blocked without verification.
2. ~~**Set 2 — checkout polish**~~ — **DONE 2026-07-12** (`feat/nft-checkout-polish`). Logged-in
   address-book prefill (`Block\Checkout::getCustomerDefaultAddress`, country-guarded against
   the allowed list; auto-estimates rates on load); in-checkout coupon (`nft/checkout/coupon` →
   `CouponManagement`, reactive summary); step indicator trimmed to Shipping → Payment. Verified:
   guest coupon apply/remove; Veronica (with an NL default address) prefills + completes an order.
3. ~~**Set 3 — sample-data surfaces**~~ — **DONE 2026-07-12**. Both were **data/config gaps, no product
   code**: MSI stockQty was already wired (`SwatchData::lowStockMap` + `nftConfigurable.stockMessage`) —
   set `cataloginventory/options/stock_threshold_qty` + low stock → "Only N left" (simple +
   configurable). Weee FPT displays + charges via the existing NFT price render + cart totals — created
   a `fixed_product_tax` Weee attribute + values + `tax/defaults/country=NL`
   (`dev/seed-weee-test-data.php`) → PDP €36 (incl €2), cart FPT line €2, grand €36. Verified in-browser.
   (Minor follow-up: an explicit FPT line in the native checkout summary — the grand total already
   includes it.)
4. ~~**Set 4 — Reports recently-compared widget**~~ — **DONE 2026-07-12** (`feat/nft-recently-compared`,
   theme + devdocs). Fully client-side (FPC-safe) mirror of recently-viewed: compare page emits a
   `data-nft-rc-record` island of the current compare set; `recently-compared.ts` records to
   localStorage (consent-gated, dedupe + cap) and renders a "Recently Compared" strip on the compare
   page (excludes the current set — so an empty compare page lists everything compared before) and the
   PDP. Store + card markup shared with recently-viewed via `util/product-strip.ts`; wired in `core.ts`
   (global, island-guarded) since the compare page loads only `nft-core.js`. Verified in-browser
   (record → strip after Clear All → PDP strip; 0 CSP, 0 legacy). No nft-core change.
5. **Set 5 — Mollie gateway (5b start)**: install Mollie sandbox, build+verify the redirect payment
   path end-to-end via the redirect map + any in-page fields; add the CSP `script-src` whitelist entry.
6. ~~**Set 6 — CSP enforce flip**~~ — **DONE 2026-07-12** (`feat/nft-csp-enforce`, nft-core + devdocs).
   Flipped `csp/mode/storefront/report_only 0` in nft-core `etc/config.xml`. No analytics whitelist
   needed — `module-google-gtag`/`-analytics`/`-adwords` self-whitelist their hosts (merged when
   enabled). Verified **under enforce** (violations block): 0 across home/category/PDP/search/login/
   contact (MISS+HIT), cart, checkout; add-to-cart works (0→1; the old post-add "edge" was a report-only
   quirk); offline place-order → success. Header now `Content-Security-Policy` (not `-Report-Only`).
7. **Later — Multishipping** (in scope, large): the ship-to-multiple-addresses flow.
