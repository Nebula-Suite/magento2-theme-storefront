# NFT module parity — tiering & full 89-module map

_Reconstructed 2026-07-11; **table refreshed 2026-07-12** after M5 native checkout (5a) +
Multishipping shipped, so the old "N/A Loki" labels are corrected to their real status. See
[`index.md`](index.md) for the roll-up. This file is the complete module → tier → status map._

## Triage rule

Templates are added **only** where the layout strip removes shopper-facing block markup.
The strip is a decorator on the module layout file collector (`magento2-layout-strip`), not
per-module XML. It strips module layout output on NFT, then NFT re-adds what it needs via
theme layout XML. Everything else gets a verification note.

## Tiers

- **Tier 1** — Storefront UX (catalog, PDP, cart, account, search, wishlist, CMS, theme shell).
  NFT's core surface. **Done.**
- **Tier 2/3** — Checkout, payment, carriers. **Native checkout (M5) is in scope** (overrode the
  earlier Loki delegation, 2026-07-11). **M5 5a is DONE** — the whole checkout is native + 0-legacy;
  the generic payment/shipping path means `Payment`, `OfflinePayments`, `OfflineShipping`,
  `CheckoutAgreements` and the live carriers `Dhl/Fedex/Ups/Usps` all work with no per-module code,
  and `ReCaptchaCheckout` is wired. **Multishipping is DONE** (native Sets A–D). What remains is
  **M5 5b** — payment/flows that need real gateway credentials, an in-page SDK, or a distinct flow:
  `Paypal`, `PaymentServicesPaypal`, `PaypalCaptcha`, `CardinalCommerce`, `Vault`, `InstantPurchase`,
  `InventoryInStorePickupFrontend`/`…Sales`, and their reCAPTCHAs
  (`ReCaptchaPaypal`/`…StorePickup`/`…CheckoutSalesRule`).
- **Tier 4** — Verify-only / infra: analytics tags, CAPTCHA, CSP, SEO (robots/sitemap), i18n,
  UI-component JS. No NFT template unless a shopper-visible surface is stripped; most are the module's
  own block rendering into an NFT page. **Re-certified under CSP-enforce 2026-07-12.**
- **Tier 6** — Dev-only (Swagger API UI). **N/A.**

## Legend

- **Core tpl** — `Y` if the core module ships frontend `.phtml`.
- **Status** — `Done` (NFT renders it), `Verify-only` (no template needed), `M5 5b` (deferred —
  gateway/credentials/SDK), `N/A dev`, `N/A`.

## Full map (89 modules)

| Module | Core tpl | Tier | Status | Note |
|---|:---:|:---:|---|---|
| `Magento_AdvancedSearch` | Y | 1 | Done | NFT template dir |
| `Magento_Bundle` | Y | 1 | Done | NFT template dir |
| `Magento_Captcha` | Y | 4 | Verify-only | Legacy CAPTCHA off by default; module renders its own block into NFT forms when enabled |
| `Magento_CardinalCommerce` | - | 2/3 | M5 5b | 3DS in-page SDK + CSP whitelist — needs gateway |
| `Magento_Catalog` | Y | 1 | Done | NFT template dir (+ Product Compare) |
| `Magento_CatalogInventory` | Y | 1 | Done | NFT template dir |
| `Magento_CatalogSearch` | Y | 1 | Done | NFT template dir |
| `Magento_CatalogWidget` | Y | 1 | Done | NFT template dir |
| `Magento_Checkout` | Y | 1 | Done | NFT template dir (native M5 checkout) |
| `Magento_CheckoutAgreements` | Y | 2/3 | Done | Rendered generically in the native M5 checkout (agreement_ids) |
| `Magento_Cms` | Y | 1 | Done | NFT template dir |
| `Magento_ConfigurableProduct` | Y | 1 | Done | PDP options via NFT Catalog/Swatches + configurable.ts |
| `Magento_ConfigurableProductSales` | - | 4 | Verify-only | No shopper phtml (JS/config/infra) |
| `Magento_Contact` | Y | 1 | Done | NFT template dir |
| `Magento_Cookie` | Y | 1 | Done | NFT template dir |
| `Magento_Csp` | - | 4 | Verify-only | NFT builds on it; CSP enforce verified 0-violation |
| `Magento_Customer` | Y | 1 | Done | NFT template dir |
| `Magento_Dhl` | - | 2/3 | Done | Live carrier via the generic M5 shipping path (once keyed) |
| `Magento_Directory` | Y | 1 | Done | NFT template dir |
| `Magento_Downloadable` | Y | 1 | Done | NFT template dir |
| `Magento_Email` | - | 4 | Verify-only | No shopper phtml (transactional email templates) |
| `Magento_Fedex` | - | 2/3 | Done | Live carrier via the generic M5 shipping path (once keyed) |
| `Magento_GiftMessage` | Y | 1 | Done | NFT template dir |
| `Magento_GoogleAdwords` | Y | 4 | Verify-only | Off by default; injects external script when enabled (CSP whitelist ships with the module) |
| `Magento_GoogleAnalytics` | Y | 4 | Verify-only | Off by default; injects external script when enabled (CSP whitelist ships) |
| `Magento_GoogleGtag` | Y | 4 | Verify-only | Off by default; injects external script when enabled (CSP whitelist ships) |
| `Magento_GoogleOptimizer` | - | 4 | Verify-only | No shopper phtml (JS/config/infra) |
| `Magento_GroupedProduct` | Y | 1 | Done | NFT template dir |
| `Magento_InstantPurchase` | Y | 2/3 | M5 5b | Needs a stored payment (Vault) + gateway |
| `Magento_InventoryConfigurableProductFrontendUi` | Y | 1 | Done | Per-variant "Only N left" (SwatchData::lowStockMap + nftConfigurable) |
| `Magento_InventoryInStorePickupFrontend` | Y | 2/3 | M5 5b | Distinct pickup delivery flow — needs pickup-source config |
| `Magento_InventoryInStorePickupSales` | - | 2/3 | M5 5b | Pickup sales infra — pairs with the pickup flow |
| `Magento_InventorySwatchesFrontendUi` | - | 4 | Verify-only | No shopper phtml (JS/config/infra) |
| `Magento_LayeredNavigation` | Y | 1 | Done | NFT template dir |
| `Magento_LoginAsCustomerAssistance` | Y | 1 | Done | NFT template dir |
| `Magento_LoginAsCustomerFrontendUi` | Y | 1 | Done | NFT template dir |
| `Magento_Msrp` | Y | 1 | Done | NFT template dir |
| `Magento_Multishipping` | Y | 2/3 | Done | Native ship-to-multiple flow, Sets A–D (2026-07-12) |
| `Magento_Newsletter` | Y | 1 | Done | NFT template dir |
| `Magento_OfflinePayments` | Y | 2/3 | Done | checkmo/banktransfer/COD/PO/free via the generic M5 payment path |
| `Magento_OfflineShipping` | - | 2/3 | Done | flatrate/free/tablerate via the generic M5 shipping path |
| `Magento_OrderCancellation` | - | 4 | Verify-only | No shopper phtml (JS/config/infra) |
| `Magento_OrderCancellationUi` | Y | 1 | Done | NFT template dir |
| `Magento_PageBuilder` | Y | 4 | N/A | Out of scope (2026-07-11 decision); Nebula_Cms is the intended owner |
| `Magento_PageCache` | Y | 1 | Done | form_key + FPC version cookie verified working |
| `Magento_Payment` | Y | 2/3 | Done | Generic payment path (M5 §5.5) — methods render with no per-module code |
| `Magento_PaymentServicesPaypal` | Y | 2/3 | M5 5b | In-page PayPal SDK — needs credentials |
| `Magento_Paypal` | Y | 2/3 | M5 5b | Smart Buttons / in-page SDK — needs credentials |
| `Magento_PaypalCaptcha` | - | 2/3 | M5 5b | Pairs with PayPal |
| `Magento_Persistent` | Y | 1 | Done | NFT template dir |
| `Magento_ProductAlert` | Y | 1 | Done | NFT template dir |
| `Magento_ProductVideo` | Y | 1 | Done | Video via NFT gallery.ts + product/view/gallery.phtml |
| `Magento_ReCaptchaCheckout` | - | 2/3 | Done | reCAPTCHA v3 wired into the native M5 place-order |
| `Magento_ReCaptchaCheckoutSalesRule` | - | 2/3 | M5 5b | Pairs with a checkout coupon + reCAPTCHA gateway flow |
| `Magento_ReCaptchaContact` | - | 4 | Verify-only | NFT reCAPTCHA v3 integration wired into the contact form |
| `Magento_ReCaptchaCustomer` | - | 4 | Verify-only | NFT reCAPTCHA integration on login/register/forgot |
| `Magento_ReCaptchaFrontendUi` | Y | 4 | Verify-only | NFT ships the reCAPTCHA field partial + recaptcha.ts |
| `Magento_ReCaptchaNewsletter` | Y | 4 | Verify-only | NFT reCAPTCHA integration on the newsletter form |
| `Magento_ReCaptchaPaypal` | - | 2/3 | M5 5b | Pairs with PayPal |
| `Magento_ReCaptchaReview` | - | 4 | Verify-only | NFT reCAPTCHA integration on the review form |
| `Magento_ReCaptchaSendFriend` | - | 4 | Verify-only | NFT reCAPTCHA integration on the send-to-friend form |
| `Magento_ReCaptchaStorePickup` | - | 2/3 | M5 5b | Pairs with in-store pickup |
| `Magento_ReCaptchaWebapiUi` | - | 4 | Verify-only | Web API only, no storefront HTML |
| `Magento_ReCaptchaWishlist` | - | 4 | Verify-only | NFT reCAPTCHA integration on wishlist actions |
| `Magento_Reports` | Y | 1 | Done | Recently-viewed + recently-compared client-side strips |
| `Magento_Review` | Y | 1 | Done | NFT template dir |
| `Magento_Robots` | Y | 4 | Verify-only | Theme-independent SEO infra (robots.txt) |
| `Magento_Rss` | Y | 1 | Done | NFT template dir |
| `Magento_Sales` | Y | 1 | Done | NFT template dir |
| `Magento_SalesRule` | - | 1 | Done | Cart coupon form (2026-07-12); fixed a latent nested-form bug in cart.phtml |
| `Magento_Search` | Y | 1 | Done | NFT template dir |
| `Magento_SendFriend` | Y | 1 | Done | NFT template dir |
| `Magento_Shipping` | Y | 1 | Done | NFT template dir |
| `Magento_Sitemap` | - | 4 | Verify-only | Theme-independent SEO infra (XML sitemap) |
| `Magento_Store` | Y | 1 | Done | NFT template dir |
| `Magento_Swagger` | Y | 6 | N/A dev | Dev/API UI only |
| `Magento_SwaggerWebapi` | - | 6 | N/A dev | Dev/API UI only |
| `Magento_SwaggerWebapiAsync` | - | 6 | N/A dev | Dev/API UI only |
| `Magento_Swatches` | Y | 1 | Done | NFT template dir |
| `Magento_Tax` | Y | 1 | Done | Cart/price totals rendered by NFT cart.phtml |
| `Magento_Theme` | Y | 1 | Done | NFT template dir |
| `Magento_Translation` | Y | 4 | Verify-only | i18n infra; no shopper template |
| `Magento_Ui` | - | 4 | Verify-only | No shopper phtml (JS/config/infra) |
| `Magento_Ups` | - | 2/3 | Done | Live carrier via the generic M5 shipping path (once keyed) |
| `Magento_Usps` | - | 2/3 | Done | Live carrier via the generic M5 shipping path (once keyed) |
| `Magento_Vault` | Y | 2/3 | M5 5b | Saved cards — needs a gateway |
| `Magento_Weee` | Y | 1 | Done | FPT display + charge (PDP/cart); needs Weee attribute+values (dev/seed-weee-test-data.php) |
| `Magento_Widget` | - | 4 | Verify-only | Widgets render into NFT surfaces (e.g. the login-container slot); no NFT template |
| `Magento_Wishlist` | Y | 1 | Done | NFT template dir |

## Roll-up (89)

**Done 51 · Verify-only 23 · M5 5b (deferred) 11 · N/A 4.** Parity-complete (Done + Verify-only) =
**74/89**. The remaining 15 = 11 M5 5b (all gateway/credential/SDK-gated) + 4 N/A
(PageBuilder + Swagger ×3).

### M5 5b — the 11 deferred (all need a real gateway/credentials or a distinct flow)

`Paypal`, `PaymentServicesPaypal`, `PaypalCaptcha`, `CardinalCommerce` (in-page SDK + CSP whitelist);
`Vault` (saved cards); `InstantPurchase` (needs Vault); `InventoryInStorePickupFrontend`/`…Sales`
(distinct pickup flow + source config); `ReCaptchaPaypal`/`…StorePickup`/`…CheckoutSalesRule` (pair
with the above). Mollie is the chosen first gateway target but is parked on profile verification.

## Backlog detail

Everything previously here is **Done** (Product Compare, Recently Compared, Weee FPT, MSI configurable
stockQty, cart coupon, Multishipping). The only non-5b item left is:

- **`Magento_PageBuilder`** (N/A) — content-type rendering (category description, product attribute
  sections, widget carousels). Nebula_Cms is the intended owner (soft-dep); NFT should render
  sensibly without it. Tracked under the Nebula CMS plan, not core M4.
