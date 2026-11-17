# NFT module-parity tracker — index

_Reconstructed 2026-07-11 from ground truth (installed `vendor/magento/module-*` frontend
areas vs. the NFT theme's template dirs). Supersedes the never-committed tracker referenced by
the `nft-module-compatibility` skill. Source of truth for module-parity status._

## The decision rule (triage)

A module needs NFT templates **only if the layout strip removes block markup a shopper sees
or interacts with**. Modules whose frontend surface is legacy-JS-only (RequireJS / Knockout /
UI-component XML), pure config/infra, or rendered by their own block into an NFT-owned surface get
a **verification note**, not templates. `/checkout` internals are owned by **Loki Checkout** —
NFT does not build checkout-internal surfaces (see `00-tiering.md`).

## Roll-up (89 frontend modules)

| Status | Count | Meaning |
|---|:---:|---|
| **Done** | 51 | Shopper surface rendered by NFT (own dir, Catalog/gallery/JS, native checkout 5a, ReCaptchaCheckout, **Weee + MSI stockQty**, **Multishipping**) |
| **Verify-only ✓** | 23 | No NFT template needed — verified 2026-07-11, **re-certified under CSP-enforce 2026-07-12** |
| **M5 5b (deferred)** | 11 | Checkout add-ons needing a real gateway/credentials or non-single-address flows (below) |
| **N/A** | 4 | PageBuilder (out of scope) + Swagger ×3 (dev API UI) |
| **Total** | **89** | |

**Parity-complete (Done + Verify-only) = 74/89.** The remaining 15 are all blocked or out of scope:
11 **M5 5b** (real gateway/credentials/SDK — PayPal, Cardinal, Vault, InStorePickup, InstantPurchase +
their reCAPTCHAs) and 4 **N/A** (PageBuilder + Swagger ×3). There is no un-blocked, shopper-facing
module left to build. The full per-module map lives in [`00-tiering.md`](00-tiering.md).

### Verify-only re-certification (2026-07-12, under CSP enforce)

Post-Multishipping browser sweep of the surfaces where the 23 verify-only modules inject/render
(home, PDP, search, cart, contact, register, login): **all 200, 0 CSP violations, 0 legacy** (precise
patterns, not prose), **analytics off** (no external script), **reCAPTCHA off → no field** (correct
default). Confirms these modules render their own blocks into NFT surfaces / stay inert without needing
an NFT template.

### M5 native checkout — 5a DONE (2026-07-12)

The legacy KnockoutJS/RequireJS checkout is **replaced by a native Alpine checkout**
(`feat/nft-m5-checkout-a`). The whole storefront — checkout included — is now **0-legacy**
(canary verified). Guest + logged-in shoppers place orders natively.

- **Done (8):** `Payment`, `OfflinePayments` (checkmo/banktransfer/COD/PO/free), `OfflineShipping`
  (flatrate/free/tablerate), `CheckoutAgreements`, and the live carriers `Dhl`/`Fedex`/`Ups`/`Usps`
  — all render through the **generic** payment/shipping path (§5.5), so they work once configured
  with no per-module code. Redirect-based PSPs work via the post-placeOrder redirect map.
- **`ReCaptchaCheckout` DONE 2026-07-12** — reCAPTCHA v3 wired into the native place-order
  (self-suppressing server validator + client token; verified OFF works / ON blocks).
- **`Multishipping` DONE 2026-07-12** — the full ship-to-multiple-addresses flow is native + 0-legacy +
  0-CSP end-to-end (entry link → guest gate → Addresses → Shipping → Billing → Overview → places N
  orders → Success). Sets A–D, all merged; reuses vendor blocks/controllers, NFT owns templates + the
  layout XML re-adding the stripped blocks. See `../multishipping-parity-plan.md`.
- **5b deferred (11):** `Paypal`, `PaymentServicesPaypal`, `PaypalCaptcha`, `CardinalCommerce`
  (in-page SDK + CSP whitelist), `Vault` (saved cards), `InventoryInStorePickupFrontend`/`…Sales`,
  `InstantPurchase`, `ReCaptchaPaypal`/`…StorePickup`/`…CheckoutSalesRule`.
- **Architecture / how to extend:** see the [`nft-checkout` skill](../../../magento2-nft-devdocs/skills/nft-checkout/SKILL.md)
  and [`../m5-native-checkout-plan.md`](../m5-native-checkout-plan.md).

### Verify-only pass (2026-07-11)

Ran the pass over the 24 asserted verify-only modules (browser sweep + source + config check).
**23 confirmed** needing no NFT template; **1 gap** found (`SalesRule`, below). Key results:

- **reCAPTCHA (7: Contact/Customer/FrontendUi/Newsletter/Review/SendFriend/Wishlist)** — NFT ships a
  purpose-built reCAPTCHA v3 integration (`Nebula\NftCore\ViewModel\ReCaptcha` + `recaptcha.ts` +
  `partials/recaptcha-field.phtml`) wired into every protected form; vendor backend validation
  intact. `ReCaptchaWebapiUi` = webapi only, no storefront HTML.
- **Analytics (GoogleAdwords/Analytics/Gtag/Optimizer)** — off by default, absent in-browser.
  ⚠️ When enabled they inject external scripts → **add a CSP `script-src` whitelist** before flipping
  CSP to enforce.
- **Legacy Captcha** — off (`customer/captcha/enable=0`); injects into forms when enabled.
- **Robots / Sitemap** — theme-independent SEO infra. `/robots.txt` + `/sitemap.xml` 404 here because
  Valet lacks the robots rewrite and no sitemap is generated — **not an NFT concern**.
- **Csp** — NFT builds on it; report-only CSP verified 0-violation across pages.
- **No shopper surface** (Email, ConfigurableProductSales, InventorySwatchesFrontendUi,
  OrderCancellation, Translation, Ui, Widget) — confirmed no stripped shopper markup.
- Contact / register / review / newsletter surfaces render with **0 legacy, 0 CSP**.
- **Canary note:** the home page trips a naïve `requirejs|jquery` grep on the CMS hero copy
  ("*No jQuery, no RequireJS, no LESS*") — a false positive, not a real dependency. Exclude that
  string when running the canary on `/`.

## What this means for M4

The storefront-UX surface (Tier 0/1) is **functionally complete**. The remaining "not done" 51
modules are overwhelmingly **N/A (Loki checkout / payment / carriers)** or **verify-only infra**,
not template work. The genuinely-shopper-facing gaps are a short tail:

### Remaining real shopper-facing work (candidates for the next set)

1. ~~**Product Compare**~~ — **DONE 2026-07-11** (`feat/nft-product-compare`). Re-added the whole
   compare surface: header badge (`nftCompare` on the `compare-products` customerData section),
   PDP "Add to Compare", and the compare page (`catalog_product_compare_index` → NFT
   `product/compare/list.phtml`, reusing the core `ListCompare` block). Add/remove/clear are native
   POST forms (form_key filled by `form-key.ts`). Verified in-browser: add→badge 1→2, page renders
   both products + attribute rows, remove/clear work, **0 CSP violations, 0 legacy**.
   The `Magento_Reports` compared-products *widget* (the "recently compared" strip) is **DONE
   2026-07-12** (`feat/nft-recently-compared`): a fully client-side (FPC-safe) mirror of
   recently-viewed on the compare page + PDP — see `00-tiering.md`.
2. ~~**`Magento_SalesRule` — cart coupon form**~~ — **DONE 2026-07-12** (`feat/nft-cart-coupon`).
   Added a native `<details>` "Apply Discount Code" form to `cart.phtml` (POST
   `checkout/cart/couponPost`, form_key): apply when empty, show applied code + Remove when set.
   Fixed a **latent nested-form bug** surfaced by this work — the items `<form>` wrapped both the
   `<section>` and the `<aside>`, so every aside sub-form (coupon **and** the shipping estimator) was
   an illegal nested form the browser dropped. Scoped the items form to the section (grid moved to a
   `<div>`). Verified in-browser: apply H20 → −€4.90 discount line, remove restores total; estimator
   now renders as a real form; qty-update + item-remove still work; 0 CSP, 0 legacy.
3. **`Magento_InventoryConfigurableProductFrontendUi`** (Backlog) — MSI salable-qty display on
   configurable PDPs. Small; only visible with MSI + configurable sample data.
4. **`Magento_Weee`** (Backlog) — FPT price display in cart/PDP. Needs Weee sample data enabled.
4. **`Magento_PageBuilder`** (Backlog / soft-dep) — Nebula_Cms owns PageBuilder content
   rendering; NFT should degrade gracefully without it. Large; track under the Nebula CMS plan,
   not core M4.

Everything else is either **verify-only** (confirm the module's own block still renders into the
NFT surface — no template) or **N/A Loki** (checkout/payment/carrier).

## Per-set workflow (unchanged)

1. Pick the next set (Product Compare is the leading candidate).
2. Branch `feat/nft-<slug>` (see `nft-git-workflow`).
3. Re-add stripped blocks via theme layout XML; build templates/view models in the correct package.
4. Build assets if TS/CSS changed (`npm --prefix …/web run build`).
5. **Verify in-browser** (source-only checks miss fatals). Run the no-legacy canary (grep = 0).
6. Update this file's roll-up + the module's row in `00-tiering.md`, add a `t<tier>-<module>.md`
   recipe if templates were written.
7. Merge to `main`, prune the branch, push.

## Notes / caveats

- Counts are derived from template-dir presence + verified NFT coverage, not from the stale
  "35/89" figure in the old skill text. Treat this file as authoritative.
- `Verify-only` rows are **asserted from module identity**, not each individually browser-checked
  this session. When touching a related page, spot-confirm the module's block still renders.
- Sample-data-dependent surfaces (Weee, MSI stockQty, tax display) self-suppress without fixtures;
  see the parity skill's sample-data note before concluding a surface is broken.
