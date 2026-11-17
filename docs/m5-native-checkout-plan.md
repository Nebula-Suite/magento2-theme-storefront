# M5 — Native NFT Checkout (plan)

> **⚠️ SUPERSEDED (2026-07-13): the native checkout has been extracted out of this theme into the
> standalone module `nebula/magento2-checkout`.** All checkout code (block, controllers, models,
> layout, `onepage.phtml`, the Alpine bundle, and now its own CSS skin) lives there — the theme no
> longer contains any onepage-checkout code. This document is kept for the M5 design history only; the
> as-built, current architecture is the `nft-checkout` skill + the module's own README
> (`package-source/nebula/magento2-checkout/README.md`). See also the report in
> `docs/checkout-comparison/`.
>
> **Status (2026-07-12): 5a complete — Sets A–F done, verified, merged.** Native Alpine checkout
> replaces the legacy KO/RequireJS bridge; the whole storefront is 0-legacy. Guest + logged-in place
> orders (offline + generic gateway/carrier + redirect-map PSPs). See the `nft-checkout` skill for the
> as-built architecture. 5b (SDK payments, Vault, pickup, multiship, checkout reCAPTCHA) remains.


_Drafted 2026-07-12. Replaces the legacy KnockoutJS checkout bridge with a native Alpine + Tailwind
checkout, closing the last legacy surface on the storefront. Supersedes the "N/A — Loki Checkout"
framing in `docs/modules/` (Loki was never installed; `/checkout` runs Magento's legacy KO checkout
today as the one sanctioned RequireJS exception)._

## 1. Goal & why now

- `/checkout` is currently the **only** page on the site that still loads RequireJS + KnockoutJS
  (`Magento_Checkout/layout/checkout_index_index.xml` re-adds `require.js` + `requirejs-config`; the
  `checkout` handle is excluded from the base-layout reset in `magento2-nft-core/etc/di.xml`). Cart
  and order-success are already native. M5 makes checkout native too.
- **Milestone outcome:** the no-legacy canary (`require.js|requirejs|jquery|data-bind|.less|knockout`)
  returns **0 across the entire storefront, including `/checkout`** — the headline parity win.
- Scope decision (2026-07-11): native checkout is in scope, overriding the earlier Loki delegation.

## 2. Current state (what exists to build on)

**Done / reusable:**
- `checkout_cart_index` + `cart.phtml` — native cart incl. coupon, qty-update, remove, shipping
  estimator, totals (Price VM).
- `checkout_onepage_success` + `success.phtml` — native, guest-safe order confirmation (the M5 end state).
- **View models:** `ShippingEstimator` (destination → shipping rates, already computes rates for a
  quote), `Directory` (country/region JSON), `Price`, `GuestSectionSnapshot`, `StoreConfig`, `Cookie`.
- **JS:** `web/ts/components/address.ts` (country→region dependent address fields), the `customerData`
  Alpine store (private-content sections, cart/customer), `form-key.ts` (FPC-safe form_key), the
  `nft-message` toast channel, the consent-aware `util/storage` + `util/config` helpers.
- **reCAPTCHA:** the NFT `ReCaptcha` VM + `recaptcha-field.phtml` + `recaptcha.ts` (v3) — extend to the
  checkout/place-order form for `Magento_ReCaptchaCheckout`.

**To replace:** `checkout_index_index.xml` (the KO/RequireJS bridge) and the reset/preload exclusions
for the `checkout` handle in `nft-core/etc/di.xml`.

## 3. Architecture decision

Three options considered:

1. **Pure server-POST multi-page** (classic M1-style). Rejected: M2 removed the onepage save
   controllers; we'd reimplement the whole flow, and shipping-rate/address UX is poor without JS.
2. **Full headless REST with customer token** (`/rest/V1/carts/mine/...`). Rejected: token auth for
   logged-in customers + masked-cart-id juggling for guests is complexity NFT doesn't need same-origin.
3. **✅ Alpine + thin same-origin nft-core JSON controllers over the checkout service contracts.**
   New controllers in `magento2-nft-core` (route `nft/checkout/*`), **session- + form_key-authenticated
   exactly like `/customer/section/load`**, that call the existing Magento service contracts:
   - `Magento\Checkout\Api\ShippingInformationManagementInterface::saveAddressInformation()` → returns
     payment methods + totals for the chosen shipping address/method.
   - `Magento\Checkout\Api\PaymentInformationManagementInterface::savePaymentInformation()` → places
     the order, returns the order id.
   - `Magento\Quote\Api\CartTotalRepositoryInterface` / `TotalsInformationManagement` → live totals.
   - `Magento\Quote\Api\GuestCart*` equivalents resolved from the checkout session for guests (no
     masked id on the wire — the controller reads `$checkoutSession->getQuote()`).
   This reuses Magento's battle-tested validation/rate/order layer, stays same-origin (no CORS/token),
   works uniformly for guest + customer, and matches the NFT `native HTML/CSS → vanilla → Alpine` ladder:
   server-render the scaffolding (address fields via `Directory`, method containers, review), Alpine
   owns only the reactive step state, fetches, and totals refresh.

**Ownership:** Alpine components + templates + layout → `magento2-theme-frontend-nft`; controllers,
endpoint DTOs, and any checkout VMs → `magento2-nft-core` (per `WORKFLOW.md`).

## 4. Scope

### MVP — Milestone 5a (single shipping address, generic methods)
- **Flows:** guest + logged-in; single shipping address.
- **Shipping:** whatever the rate request returns — **rendered generically** (§5.5), so offline
  (`flatrate`/`freeshipping`/`tablerate`) *and* any third-party shipping extension work with no
  per-carrier code. Live carriers (UPS/USPS/FedEx/DHL) render too once credentials are configured.
- **Payment:** **all methods rendered generically** (§5.5) — offline (`checkmo`, `banktransfer`,
  `cashondelivery`, `purchaseorder`, `free`) place the order directly; **redirect-based gateways
  (Mollie, MultiSafepay, Adyen redirect, PayNL, Buckaroo, …) work in 5a** via the post-`placeOrder`
  redirect map + `additional_data` passthrough. No bespoke renderer per gateway.
- **Features:** coupon (done, reuse in review), totals (subtotal/discount/shipping/tax/Weee/grand),
  `Magento_CheckoutAgreements` terms checkbox (config-gated), `Magento_ReCaptchaCheckout` on place-order.
- **End:** order placement → gateway redirect if requested, else the existing `success.phtml`.

### Deferred — Milestone 5b (own follow-up sets)
Only methods that need **embedded/in-page JS** (not a simple redirect): PayPal Smart Buttons +
`PaymentServicesPaypal` + `PaypalCaptcha`, `CardinalCommerce` 3DS, Stripe/Adyen in-page card fields
(external SDK → CSP `script-src` whitelist), `Magento_Vault` (saved cards). Plus non-single-address
flows: `Magento_InventoryInStorePickup*`, `Magento_Multishipping`, `Magento_InstantPurchase`,
`ReCaptchaPaypal`/`ReCaptchaStorePickup`/`ReCaptchaCheckoutSalesRule`.

## 5. Work breakdown (branch-per-set)

- **Set A — Shell + reset flip.** Remove the KO/RequireJS bridge: drop `require.js`/`requirejs-config`
  from `checkout_index_index.xml`, remove the `checkout` handle from `excludeFromResets` /
  `excludedPaths` of `Model\Speculation\RuleSet` in `nft-core/etc/di.xml` (so the reset strips the KO layout), add a native
  `checkout_index_index.xml` re-adding a single `checkout.root` container + NFT template. Guest/sign-in
  gate (login-or-continue-as-guest, honoring `checkout/options/guest_checkout`). Empty-cart guard.
- **Set B — Shipping step.** Server-rendered address form (reuse `address.ts` + `Directory` VM; email
  field for guests), shipping-method list (extend `ShippingEstimator` to render selectable rates),
  `nftCheckout` Alpine component posts to `nft/checkout/shipping-information` → receives payment methods
  + refreshed totals.
- **Set C — Payment step.** **Generic** payment-method list (§5.5): one row template driving
  `title` + method `getChildHtml`/info + a category icon; method-specific `additional_data` inputs
  post through untouched. Billing address (same-as-shipping toggle, else a second address form),
  agreements checkbox.
- **Set D — Review + place order + redirect resolution.** Line items + totals + coupon (reuse cart
  partials), place-order posts to `nft/checkout/payment-information` → order id. **Resolve the
  post-order redirect** (§5.5): honor the order payment's redirect URL / the method_code→redirect map;
  else `window.location` to `success`. Wire the checkout reCAPTCHA token into the place-order payload.
- **Set E — Resilience.** Loading/disabled states, server-error surfacing via `nft-message`, session
  expiry / stock-change / price-change handling, totals recalculation on every step, back/forward.
- **Set F — Legacy-removal proof.** Re-run the no-legacy canary on `/checkout` (0 hits) and the CSP
  check (report-only → 0 violations). Update `docs/modules/` (21 modules → Done/Deferred), flip the
  tracker language from "M5 program" to per-module status, and update the HANDOVER.

## 5.5 Provider compatibility strategy (max payment/shipping coverage)

_Cross-checked against a shipping commercial native checkout (WiMakeIT `wimakeit/module-checkout`):
same stack — Alpine + server-rendered + **standard Magento REST/service layer, no proprietary
JSON-API**, CSP-safe. Its compatibility comes from **not** building per-method UI. Adopt the same._

The rule: **render methods generically off Magento's native data; never hand-code a renderer per
gateway/carrier.** That is what lets third-party shipping/payment/tax/gift-message extensions keep
working with no adapters.

1. **Generic payment rendering.** Read the method list from the native config provider
   (`PaymentMethodManagement` / `Magento\Checkout\Model\DefaultConfigProvider` payment section). Each
   row = the method `title` + a neutral category icon (card / bank / wallet / cash / voucher, mapped by
   method code with a title-keyword fallback) + whatever the method renders itself
   (`$block->getChildHtml()` / info template). Do **not** switch on method code in the template.
2. **`additional_data` passthrough.** Some methods inject their own inputs (Mollie issuer, PO number,
   agreement id, hosted-field tokens). Namespace those inputs and post them verbatim as
   `paymentMethod.additional_data` to `savePaymentInformation` — no per-method wiring.
3. **Post-`placeOrder` redirect resolution (the key to redirect gateways).** After the order id comes
   back, resolve a redirect in this order: (a) the order payment's own place-redirect URL
   (`getOrderPlaceRedirectUrl()` / `checkout/onepage/success` override); (b) a **config-driven
   `method_code → redirect route` map** in `nft-core` seeded for the common gateways (`mollie_methods_*`,
   MultiSafepay, PayNL, Buckaroo, Adyen redirect) with an **admin field for custom gateways**; (c) fall
   back to `success.phtml`. This is what makes redirect-based PSPs work without touching their code.
4. **Generic shipping rendering.** Render every rate the request returns (`carrier_code`,
   `method_code`, `carrier_title`, `method_title`, price), plus optional per-method ETA from
   `extension_attributes` (`delivery_date` / `eta` / `lead_time` / `estimated_delivery`) when a carrier
   supplies it. Works for offline, live carriers, and third-party shipping extensions uniformly.
5. **Reuse, don't reimplement:** coupon (done), tax, gift message, newsletter opt-in all ride the
   native quote/totals — surface them, don't rebuild.
6. **Config-rebuild resilience (optional, from WiMakeIT):** if `DefaultConfigProvider` throws, rebuild
   the minimal checkout config (methods + totals) from the quote/DB so checkout degrades instead of
   white-screening.

**Net effect:** in-page-SDK methods (PayPal Smart Buttons, Stripe/Adyen card fields, 3DS, Vault) are the
*only* ones that need per-method work (5b, + CSP whitelist). Everything else — all offline methods, all
redirect PSPs, all shipping carriers/extensions — is covered by the generic path in 5a.

## 6. Endpoints (nft-core, route `nft/checkout`)

| Endpoint | Method | Wraps | Returns |
|---|---|---|---|
| `nft/checkout/shippingInformation` | POST (form_key) | `ShippingInformationManagement::saveAddressInformation` | payment methods + totals |
| `nft/checkout/paymentInformation` | POST (form_key) | `PaymentInformationManagement::savePaymentInformation` | order id (or errors) |
| `nft/checkout/totals` | POST (form_key) | `TotalsInformationManagement::calculate` | live totals |
| `nft/checkout/shippingMethods` | GET | `ShipmentEstimation::estimateByExtendedAddress` | rate list |

All are `HttpPostActionInterface` (except the GET), CSRF via form_key, session-scoped to the current
checkout quote (guest or customer). JSON in/out; no Bearer token.

## 7. Module mapping (the 21)

**5a addresses:** OfflinePayments, Payment, OfflineShipping, CheckoutAgreements, ReCaptchaCheckout.
**5b:** Paypal, PaymentServicesPaypal, PaypalCaptcha, CardinalCommerce, Vault, Ups, Usps, Fedex, Dhl,
InventoryInStorePickupFrontend, InventoryInStorePickupSales, Multishipping, InstantPurchase,
ReCaptchaPaypal, ReCaptchaStorePickup, ReCaptchaCheckoutSalesRule.

## 8. Verification (in-browser is authoritative)

- **Full guest checkout to placement:** add product → checkout → address + email → shipping method →
  payment (checkmo) → agree terms → place order → land on `success.phtml` with an order number.
- **Logged-in checkout:** address prefilled from the customer address book (`Directory` + customer
  section), place order, verify in admin sales grid.
- **Totals correctness:** coupon + tax + shipping recompute at each step; grand total matches admin.
- **No-legacy canary on `/checkout` = 0** (the milestone gate). **CSP report-only = 0 violations.**
- Edge cases: empty cart redirect, guest-checkout-disabled path, out-of-stock at placement, session
  timeout.

## 9. Risks & gotchas

- **Checkout is uncacheable** — `cacheable="false"`; no FPC concerns, but private-content version /
  customerData still drives the header. Order placement bumps the section version (cart empties).
- **Reset flip is the risky step (Set A):** removing the `checkout` exclusion strips the KO layout
  globally; verify no other page depends on that handle before flipping. Keep it a small, reversible set.
- **form_key + session auth** for the JSON controllers must match the `/customer/section/load` pattern
  (X-Requested-With, same-origin, form_key) so it survives FPC on the pages that link into checkout.
- **CSP:** 5a is inline-free (Alpine CSP build). 5b PayPal/Cardinal SDKs are external scripts → each
  needs a `script-src` whitelist entry **before** the CSP enforce flip (already an open CSP item).
- **Region/country validation** must mirror Magento's (required-region countries) — `address.ts` +
  `Directory` already model this; reuse, don't reinvent.
- **Guest vs customer quote resolution** in the controllers: always read `$checkoutSession->getQuote()`;
  never trust a cart id from the client.
- **Post-order redirect resolution** (§5.5) is the highest-compatibility-risk piece: a redirect PSP that
  is neither map-seeded nor exposing a place-redirect URL will land on `success.phtml` without having
  taken payment. Seed the common gateways, expose the admin custom-gateway field, and verify each PSP the
  store actually uses before enabling it. Keep the map data-driven (config), not hard-coded in JS.
- **Generic payment rendering** must not switch on method code in the template — doing so silently breaks
  third-party methods. Enforce in review.

## 10. Sequencing

5a Sets A→F in order (A is the reset-flip gate; do it first and verify the KO removal in isolation).
5b is a separate plan drafted after 5a lands and the site is proven 0-legacy. The CSP enforce flip
should wait until at least the analytics whitelist + 5a are done (checkout must be clean under enforce).
