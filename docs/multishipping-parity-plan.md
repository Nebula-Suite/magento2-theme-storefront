# Multishipping native parity — plan

_Written 2026-07-12. Scopes the ship-to-multiple-addresses flow (`Magento_Multishipping`), the last
large in-scope parity item after M5. Source of truth for status stays `docs/modules/index.md`._

## Finding (why it needs work, and how much)

- The base-layout reset is **opt-out** — it strips every module's base layout unless excluded — so all
  17 `multishipping_checkout_*` layout handles are stripped, and NFT ships **no** Multishipping
  templates. Multishipping is **enabled by default** (`multishipping/options/checkout_multiple=1`), so
  today the flow renders unstyled/broken under NFT.
- **Good news:** the flow is **server-rendered** — 14 phtml templates, only **1** with `data-bind`
  (KO), and 4 tiny JS files. So parity = the standard NFT module-parity pattern: **re-add the stripped
  blocks via theme layout XML + NFT Tailwind templates that reuse the vendor blocks + controllers**,
  with native Alpine/vanilla for the few interactive bits. This is **not** a controller rewrite like
  the M5 main checkout (which replaced a KO/RequireJS SPA). Much more tractable.

## The flow (vendor, logged-in only)

Guests hit a login/register gate first. Entry is the cart page's "Check Out with Multiple Addresses"
link → `multishipping/checkout/login` → `/index` → the wizard:

1. **Addresses** (`multishipping_checkout_addresses`) — assign each cart item (per qty unit) to a
   shipping address chosen from the address book (or add a new one). Block
   `Magento\Multishipping\Block\Checkout\Addresses` (`getItems`, `getAddressesHtmlSelect`,
   `getAddressOptions`, `getPostActionUrl`, `getNewAddressUrl`). POST → `Checkout/AddressesPost`.
2. **Shipping** (`multishipping_checkout_shipping`) — choose a shipping method **per destination
   address**. Block `Checkout\Shipping`. POST → `Checkout/ShippingPost`.
3. **Billing** (`multishipping_checkout_billing`) — choose a payment method. Block `Checkout\Billing`.
   Render **generically** off Magento's payment config (no per-method switch, as M5 §5.5). POST →
   `Checkout/Overview`.
4. **Overview** (`multishipping_checkout_overview`) — review the per-address orders + totals +
   agreements, then place → creates **N orders** (one per address). POST → `Checkout/OverviewPost`.
5. **Success** (`multishipping_checkout_success`) — the created order numbers.

Plus address sub-pages (`address/select`, `address/newshipping`, `address/editshipping`,
`address/newbilling`, `address/editbilling`) and `login` / `register`.

## Sets (branch-per-set `feat/nft-multiship-<x>`, verify in-browser, update the tracker)

- **Set A — Entry + Addresses step. ✅ DONE 2026-07-12** (`feat/nft-multiship-a`, theme + devdocs;
  no nft-core change). Added the "Check Out with Multiple Addresses" link to the NFT `cart.phtml`
  (logged-in only — reuses the vendor `Link` block, which self-suppresses when multishipping is
  unavailable; the guest gate is Set D). Re-added `multishipping_checkout_addresses` via theme layout
  XML + NFT `checkout/addresses.phtml` — item rows (thumbnail + name + selected options mirroring the
  cart renderer), per-item qty + address `<select>` (from `getAddressOptions`), Remove, Continue,
  Update Qty & Addresses, Enter a New Address. The three actions are **distinct named submit buttons**
  (`continue`/`new_address` flags posted only by the clicked button) — no JS needed, so the vendor
  `AddressesPost` routes correctly; Remove re-targets the same form via `formaction` (no nested forms);
  form_key via `form-key.ts`. Address sub-pages: re-added `multishipping_checkout_customer_address`
  (shared by new/edit shipping+billing — reuses the existing NFT `Magento_Customer::address/edit.phtml`)
  and `multishipping_checkout_address_selectbilling` (NFT `checkout/address/select.phtml`). The
  standalone `_select` handle is dead (no controller — only `selectBilling` routes). **Two shared-template
  edits were needed:** (1) NFT `address/edit.phtml` now posts `success_url`/`error_url` (empty in the
  account flow → default; populated by the multishipping controllers → the save returns into the wizard
  via `shippingSaved`); (2) it renders an H1 from `$block->getTitle()` (set only by the multishipping
  controllers, so no double heading in the account flow, which gets its H1 from the `customer_account`
  handle). Seed extended: Veronica (`roni_cost@example.com`) gets a 2nd NL shipping address (Rotterdam).
  **Verified in-browser** (Veronica, 2 saved addresses): link → addresses → assign → Update persists →
  Continue routes to `shipping`; Enter-a-New-Address → save → returns to addresses with the new address
  added (options 2→3); Remove drops a row; new/edit-address form 7/7 fields; selectBilling 2 cards.
  **0 CSP violations under enforce, 0-legacy canary** across every page.
- **Set B — Shipping + Billing steps. ✅ DONE 2026-07-12** (`feat/nft-multiship-b`, theme only).
  `checkout/shipping.phtml` — per-address rate groups (reuse `Block\Checkout\Shipping`), radios
  `shipping_method[<addressId>]`, the first available rate auto-selected when none is saved (so
  Continue always posts a method — vendor leaves it blank), items rendered directly from the quote
  item, native POST → `shippingPost`. `checkout/billing.phtml` — billing-address box + Change link
  (→ `selectBilling`), payment radios rendered **generically** off `getMethods()` (the block already
  filters to multishipping-capable methods — Mollie/PayPal gateways exclude themselves, so only offline
  `checkmo`/`free` show; `payment[method]`), native POST → `overviewPost`. No KO/RequireJS ported.
  **Verified in-browser:** Addresses → Continue → Shipping (2 rates, 1 pre-checked) → Continue → Billing
  (checkmo, 1 checked) → Continue routes to `overview`. **0 CSP under enforce, 0-legacy canary.**
- **Set C — Overview + Success. ✅ DONE 2026-07-12** (`feat/nft-multiship-c`, theme only).
  `checkout/overview.phtml` — billing address + payment method, then each destination (address,
  shipping method, items price/qty/subtotal, per-address totals) + grand total + Place Order; items,
  totals and payment rendered directly (no vendor renderer-list/KO), native POST → `overviewPost`
  (`createOrders()` places N orders). `checkout/success.phtml` — created order numbers + ship-to +
  Continue Shopping. `checkout/results.phtml` — partial-failure report (succeeded orders + failed
  addresses with errors). Agreements are off on this store; active-agreement checkboxes are a
  follow-up. **Verified in-browser end-to-end:** 2 items → 2 addresses → shipping → billing → overview
  (2 sections, grand total) → Place Order → **success with 2 order numbers (one per address)**.
  **0 CSP under enforce, 0-legacy canary** across the whole flow.
- **Set D — Gate + partials + verify. ✅ DONE 2026-07-12** (`feat/nft-multiship-d`, theme + devdocs).
  **Gate:** the `multishipping_checkout_login` / `_register` handles are pure `<update handle=
  "customer_account_login/create"/>` (which survive the reset), so the gate **reuses the NFT native
  login/register forms with no new templates** — verified: guest → `multishipping/checkout` redirects
  to the NFT Sign In gate, and login proceeds straight to the addresses step (register gate renders
  too). With the gate working, the cart entry link is no longer logged-in-gated — guests see it and
  hit the gate (full parity). **Partials:** `item/default` / `overview/item` / `billing/items` were
  **not needed** — items are rendered directly in every step (no vendor renderer-list). Known minor
  follow-ups (not blockers): the `billing/items` **virtual-items box** (only for a cart with virtual
  products shipped to multiple addresses — uncommon) and **active-agreement checkboxes** on Overview
  (agreements are off on this store). **Verify:** full-flow **0-CSP under enforce + 0-legacy** confirmed
  across Addresses → Shipping → Billing → Overview → Success + the guest gate; tracker + HANDOVER updated.

## Approach notes / gotchas

- **Reuse vendor controllers + blocks**; NFT only owns templates + the layout XML that re-adds the
  stripped blocks. Same pattern as the rest of M4 parity — no `nft/checkout/*`-style controllers.
- **Logged-in only.** Guests get the login/register gate; no guest multishipping.
- **N orders, not one** — multishipping places multiple orders and has **no single post-place redirect**
  (unlike the M5 redirect PSP path). Offline payments first; redirect-gateway multishipping is out of
  scope for now (Mollie etc. target the single-address checkout).
- **CSP is now ENFORCE** — every template must be 0-violation: no inline scripts, native Alpine
  (`@alpinejs/csp`) / vanilla, `style=""` only where the split `style-src-attr` allows. Verify in-browser.
- **Test data:** needs a logged-in customer with **≥2** saved shipping addresses + a multi-qty cart.
  The seeded NL customers have 1 address — add a 2nd (extend `seed-nl-test-data.php`) before verifying
  Set A. Veronica (`roni_cost@example.com`) is the natural test account.
- The `js/components.phtml` (the 1 KO template) is the RequireJS `Magento_Ui/js` bootstrap for the
  address-select widget — replace with a small Alpine/vanilla enhancement, don't port it.

## Status

**COMPLETE 2026-07-12 — Sets A + B + C + D all DONE.** The ship-to-multiple-addresses flow
(`Magento_Multishipping`) is fully native + 0-legacy + 0-CSP-under-enforce end-to-end: cart entry link
→ (guest gate reuses the NFT login/register) → Addresses → Shipping → Billing → Overview → places N
orders → Success/Results. Reused every vendor block/controller; NFT owns only templates + the layout
XML that re-adds the reset-stripped blocks (no controller rewrites). **Known minor follow-ups** (not
blockers): the `billing/items` virtual-items box (virtual products in a multi-address cart — uncommon)
and active-agreement checkboxes on Overview (agreements off on this store); redirect-gateway
multishipping stays out of scope (offline payments only — Mollie targets single-address). Predecessor
context: M5 main checkout is native + 0-legacy; CSP is enforce; Mollie redirect-resolver built.
