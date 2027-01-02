# Changelog

All notable changes to this package are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

Versions move in **lockstep** across every package in the NFT stack.

## [Unreleased]

### Added
- **Account drawer slots.** The `nft.account.panel.login` container renders inside the guest sign-in form of the My Account drawer, under the Sign In button, and `nft.account.panel.extra` renders under the Forgot password and Create Account links. Both are empty by default and emit no whitespace. A module or a widget targets them by name, so the drawer can carry the passkey button or a CMS block without a template override.

### Fixed

- **Long text without spaces no longer overflows** a layered navigation filter option or the wishlist RSS row. The text now wraps, and the checkbox and product count keep their size.
- **Images carry width and height.** The storefront's images now name their size, so the page no longer shifts while they load. An image on an external address still has none.
- **A long store name shown as the header logo no longer runs into the search button on phones.** It wraps in the space the icons leave, breaking a long word if it must, and uses the base text size below 30rem.
- **A wide header logo no longer runs under the header icons on phones.** The logo now shrinks, keeping its ratio, in the space the icons leave. In the Compact header the icons no longer spill over it below 64rem.
- **One header logo when a separate dark logo is set.** Both images showed next to each other in light and dark mode. Now light mode shows the normal logo and dark mode the dark one.
- **Nine more classes on the Pro class list.** `web/css/pro-classes.txt` now names the button and placeholder classes Nebula Pro templates use.

## [1.3.0] - 2026-12-13

### Added

- **A theme can set the PDP gallery `sizes` from view.xml.** Declare a `gallery_sizes` var in `<vars module="Magento_Catalog">`. It applies when neither a `sizes` layout argument nor the active variant manifest sets one, so no template override is needed. See Set the gallery image sizes in the child theme guide.

### Changed

- **Error toasts on a layout B bundle page sit above the slim buy bar below 64rem.** At the top they covered the hero Add to Cart once the shopper scrolled it up. Desktop placement is unchanged.
- **One card grid primitive (nebula-frontend#254).** Category listing, search, the catalog products widget, related, upsell, same category, cart cross-sell, recently viewed and recently compared all use `nft-grid` (`components/grid.css`) instead of `auto-grid` and per-component `repeat()` rules. The column count follows from the narrowest card and a cap, with no breakpoints. New tokens: `--grid-card-min` (12.5rem), `--grid-gap` (1.5rem), `--grid-row-gap` (2.5rem), `--grid-max-cols` (no cap), `--grid-tile-min` (9rem) and `--grid-tile-max-cols` (6, subcategory cards). Product strips (`nft-grid-strip`) cap at 4. Recently viewed and recently compared strips now show one column below about 416px, where they showed two up to 30rem.

- **Product card internals follow the card's own width (nebula-frontend#260).** A product card in a grid, strip or slider is now a container (`container: product-card / inline-size`). Below 12rem of inner card width (inside any skin padding and border) the name, swatch and add to cart spacing tighten and the button text drops to the small size, whatever the viewport. Skins can set `--card-btn-px-narrow`, `--card-btn-font-size-narrow` and `--card-btn-line-height-narrow`. Cards with more than 12rem inside look as before, which keeps every card of a 224px grid column unchanged in both bundled skins.

- **Product cards line up row by row in the category listing (nebula-frontend#260).** Each card in the listing grid now spans four rows of the grid (head with image, brand and name, meta with price and stock, options with swatches, action with the button) and takes them over as a subgrid, so name, price, swatches and button sit on one line per card row whatever each card holds. The card template gained `card-head`, `card-meta` and `card-options` wrappers. Promo bands and tiles pinned with `--grid-row` are scaled to the same rows. Opt in with the `nft-grid-aligned` class on the grid, which the category listing sets; strips, the widget grid and the slider are unchanged. Inside an aligned grid the container for the card width queries sits on each cell instead of the card, because a container cannot be a subgrid, so the narrow add to cart top padding does not tighten there. The aligned rules live in their own `nft-aligned` cascade layer above `utilities`, because the card `li` carries variant utilities such as `flex` that would otherwise beat the subgrid. The grid row gap moves from the grid to the bottom margin of each card, band and tile.

- **Theme code renamed (nebula-frontend#175 part 3).** `Nebula/Nft` is now `Nebula/Storefront`, titled "Nebula Storefront". A child theme must declare `<parent>Nebula/Storefront</parent>`. See the `Nebula_StorefrontCore` changelog for the upgrade.

### Fixed

- **Split hero banner image is square on Free shops (nebula-frontend#252).** `.cms-content img` gave the full bleed `.nebula-banner-img` the content image radius, so the image looked rounded next to its square text panel. The rule now skips banner media; content images keep the surface radius. Pro already reset it.
- **Square inner corners in the qty stepper (Nebula-Suite/nebula-frontend#269).** The number field inside `.qty-stepper` (product page, bundle option cards, cart) kept the base input radius and showed small rounded corners against its divider lines. It now has no radius of its own; the stepper's outer border keeps `--radius-control`.
- **A filter tick on a path filter page goes straight to its link (Nebula-Suite/nebula-pro#99).** Each filter check box carries the server's toggle link as `data-href`. When exactly one box changed and that link leaves the page's path, the partial reload requests it instead of the query URL `formUrl()` writes, so with Find Pro's filters in the category path a tick costs no redirect, and unticking a filter that sits in the path removes it. Find Free writes links on the same path, so nothing changes there. Radios, ranges and several ticks before Apply keep `formUrl()`.

### Added

- **Utilities Nebula Pro templates use are in the bundle (Nebula-Suite/nebula-pro#125).** `web/css/pro-classes.txt` lists the classes Pro storefront templates use and the build reads it as a Tailwind `@source`, so a fresh Pro shop without Node renders tiles, banners, columns, grids, quote cards and video with their utilities, responsive pairs included. It is generated from nebula-pro, whose CI fails when a Pro template needs a class the list lacks. nft-core grows by about 5.2 kB (1 kB gzipped).

- **A theme can set the PDP gallery `sizes` from layout XML (nebula-frontend#220).** Give the gallery block a `sizes` argument and it wins over the layout manifest, so a child theme that widens the media column can announce its real slot width. The default also follows the grid now: the two column split starts at 68rem (the 64rem container plus page padding), not 72rem, and a 64rem to 68rem stacked page uses `100vw - 4rem`.

- **Hooks beside the new password fields on the account edit form.** `customer_account_edit` has two containers, `customer.edit.password.before` and `customer.edit.password.after`, rendered above New Password and below Confirm New Password. A module can place a note there (for example that saving a new password signs the customer out) without overriding `form/edit.phtml`. As with any module block on NFT, list it under `keptBlocks` for `customer_account_edit.xml` or the layout strip drops it (see docs/developer/extending/from-a-module.md, Placing your own markup). Both show only while Change Password is ticked; empty containers add no markup.

- **Item thumbnails in the grouped product table.** Each row under "Items in this set" shows a small photo (the item's small image, then its thumbnail, then the placeholder), lazy loaded at 48 by 48 pixels with the item name as alt text. Quantity inputs and add to cart are unchanged.

- **Back/forward cache headers.** nft-core now drops `no-store` from pages the full page cache may store on NFT storefronts, so the restore handler added in 1.0.0 has pages to restore without a core patch. See nft-core's changelog.

- The cart and the order view (account, guest and print) let a module supply what a line shows as its name, unit price and row total, through the `nebula_nft_line_display` event. A kit or bundled set can show its own title and total instead of a placeholder name and 0.00. Without an observer the output is unchanged. See the README, Line display hook.
- `Magento_Catalog::partials/selection-summary.phtml` has a server mode. Pass `lines` (label, amount, optional `editHref`), `total`, and optionally `statusText`, `complete` and `bomHtml`, and the summary renders on the server and works without JavaScript, with an Edit link per line and a slot for a bill of materials. Without `lines` it is the Alpine summary the bundle and downloadable pickers use, unchanged.

- **Styles for the selection parts.** `status`, `notice`, `delta`, `choice` and `section-tick` components, plus a `.c-choice-group` grid. `.c-notice` is styled through `[data-tone]` so existing banners without a tone are untouched.
- **Styles for the step flow and buy bar.** `step-flow` and `buy-bar` components. The buy bar stays fixed to the viewport foot on narrow screens only.

### Changed

- **Bundle layout C is a step flow, not an accordion.** Options render through `ui/step-flow` instead of `<details data-step>`, so every step is in the page without JS and none folds. `nftBundleOptions` restates each tick (`data-state`, chosen summary) as choices are made; `steps()`, `openStep()`, `nextStep()`, `stepDone()`, `stepChosen()` and `stepAction()` are gone. The layout C buy row and the layout B slim bar render through `ui/buy-bar`.

### Fixed

- **The MSRP popup opens again after Back.** A dialog driven by `x-htmldialog` (MSRP price popup, shipment tracking, order cancellation) kept its Alpine `open` flag true when the back/forward cache restore closed it, so the next click did nothing. The restore now closes these dialogs through their own cancel handler.
- **Desktop search results close after Back.** When the browser restores a page from its back/forward cache, the header search closes its results and drops a pending request, so a shopper no longer returns to a stale open list.
- **Child themes with their own apple-touch-icon no longer get a 500 on every page (Nebula-Suite/nebula-frontend#148).** NFT added its 180px touch icon as a layout head asset, and a child link with the same `rel` and `sizes` landed in the same asset group, which Magento tried to merge as `png` and threw. The default now renders from `Magento_Theme::partials/touch-icon.phtml` and is left out when the head already declares an `apple-touch-icon`. A child theme can also ship its own `Magento_Theme/web/apple-touch-icon.png` instead. A `<remove src="Magento_Theme::apple-touch-icon.png"/>` workaround is no longer needed and matches nothing now.
- **Sharp product page images on Retina screens.** Bundle option cards serve a 280/560 px srcset (`sizes="auto, 17rem"`) instead of a 75 px thumbnail, and gallery thumbnails (`product_page_image_small`) go from 90 to 192 px, so both stay sharp at device pixel ratio 2. New view.xml ids `bundle_option_card` and `bundle_option_card_large`. A child theme that overrides `product_page_image_small` keeps its own size.

- The demo store notice (Stores > Configuration > General > Design > HTML Head > Display Demo Store Notice) shows again. The layout reset had stripped `global_notices` and the theme never re-added it. It renders as a slim bar above the header on the skin's brand colours.
- **Flash messages overlay the page instead of pushing it down (Nebula-Suite/nebula-frontend#128).** The messages region is a fixed `.nft-toasts` stack (top right from 48rem, full width below), so the sign out message and every other session message no longer shift the layout. Errors and warnings use `role="alert"`, the region itself is `role="status"`.

## [1.2.0]

No changes in this package. The version moves in lockstep with the stack.

## [1.0.0]

### Added

- **StoreInfo fields render everywhere they fit.** `Siteation_StoreInfo/templates/notice.phtml` (notice bar),
  `footer-info.phtml` (contact, hours and company band, socials removed from it), `schema.phtml` (guarded
  JSON-LD), `Magento_Contact::partials/store-details.phtml` (contact page) and
  `Magento_Theme::partials/footer-socials.phtml`, the social row the simple, columns and minimal footers
  render. The module's own footer, notice and schema blocks are removed so nothing renders twice.

### Fixed
- Ship the Nebula favicon (`favicon.ico` 16, 32, 48) and an apple-touch-icon in the NFT theme. A favicon uploaded under Content > Design > Configuration still wins.

- **`.btn.--danger-outline` text holds AA in dark mode.** The variant took its text and hover tint from `--color-error-fill`, a lightness-capped fill token that sits at 2.8 to 3.6:1 on dark surfaces. It now uses `--color-error`, which is identical in light mode and holds AA on dark.

### Changed

- **PDP merchandising panels are Pro.** `catalog_product_view.xml` no longer declares the highlights, profile and band blocks or the `pdp_band` argument, and `highlights.phtml` and `profile.phtml` moved to nft-pro. `view.phtml` reads the band view model from the `pdp_band_block` child instead of its own `pdp_band` argument; without the child it renders no band. A skin or child theme that overrode `Magento_Catalog::product/view/highlights.phtml` or `profile.phtml` must override `Nebula_NftPro::product/view/...` instead.
- **Bundle layouts B and C are Pro.** `catalog_product_view_type_bundle.xml` binds `bundle_layout` to `Nebula\NftCore\Model\BundleLayoutInterface`, and `product/view.phtml` reads the layout keys from it. The layout B and C rules left `components/bundle.css` for nft-pro's `module.css`; the markup stays in the theme.
- **Pro menu variants left the theme.** Their CSS moved from `web/css/components/nav.css` to nft-pro `module.css`; the two `.nft-header-compact` rules stay for the Free compact header. `menu-dispatcher.phtml` merges a `variant_data` block argument into the variant data, with the core keys winning. `navigation.ts` and `nav-overflow.ts` stay in the theme bundle because they drive the Free inline bar.
- **Showcase gallery script moved to nft-pro.** The catalog bundle no longer registers `nftGalleryShowcase`. It sets `window.nftGalleryFactory` to the `nftGallery` factory instead, for a module that extends the gallery.
- **Pro gallery manifests moved to nft-pro.** The theme ships rail, slider and thumbs-below; grid, hero-grid, stack, stack-index and showcase come from nft-pro. The gallery template is unchanged.
- **Header variants centered, clean and stacked are Pro.** The theme keeps classic and compact. `header-centered.css`, `header-stacked.css` and the centered grid, wordmark and stacked utility rules left `app.css` and `layout.css` for nft-pro. The child fixture header now aliases `compact.phtml`.
- **Find styles left the theme.** `components/find.css` is now `components/search-results.css` and keeps the results card shared with the classic dropdown. The `.c-find` popover rules ship with Nebula_Find.
- **Grouped specifications are Pro.** `catalog_product_view.xml` no longer binds `spec_groups` to `product.attributes`; nft-pro binds it from its own layout. `attributes.phtml` renders the flat list when the argument is absent.
- **Midnight skin uses the compact header.** `skins/midnight.json` asks for `compact` instead of `clean`, so Midnight stays on a Free header. A shop that picks the header by hand is unaffected.
- **Grid promo band and editorial tile are Pro.** `catalog_category_view.xml` no longer declares the `grid_promo` and `grid_tile` arguments or the `nft.grid.promo` and `nft.grid.tile` blocks; nft-pro adds the blocks. `list.phtml` now reads each view model from its child block's `view_model` argument instead of a `grid_promo` or `grid_tile` argument on the list block, and calls `placement()` on the tile view model, so it names no Pro class. Free renders the cards only.
- **Product page jump bar moved to Nebula Pro.** The `jump` and `jump-tabs` manifests and `components/jump-nav.css` left the theme. `product/view.phtml` renders the bar through the active variant's template; Free shows the `tabs` details.
- **Icon button label and footer wordmark text single class.** `icon-btn__label` is now `icon-btn-label` (cart edit and remove buttons) and `footer-wordmark__text` is now `footer-wordmark-text`. A skin that selects the old names must select the new ones. No skin in the repo, `nebula-demos` or `nebula-pro` did.
- **PDP page shell and empty bundle notice single class.** `.c-pdp-page` carries its own block and inline padding (`container c-pdp-page`, without `px-4 py-8 sm:px-6 lg:px-8`), and the empty notice in `bundle/options.phtml` is `.bundle-options-empty` instead of `text-sm text-muted`. A skin that styled the shell through those utilities must target `.c-pdp-page`.
- **Order success badge and impersonation notice single class.** `c-order-success__badge` and `c-impersonation-notice__action` are gone. The success page wrapper is now `.c-order-success` and its badge is `.c-order-success > div:first-child`; the notice action is `.c-impersonation-notice > a`. A skin that selects the old names must select the new ones. No skin in the repo, `nebula-demos` or `nebula-pro` did.
- **Toast dismiss single class.** `c-toast__dismiss` is gone from `partials/messages.phtml`; the dismiss button is `.toast [data-dismiss]`. A skin or e2e spec that selects the old class must select the new one.
- **PDP and product band single class.** `c-pdp__media`, `c-pdp__info`, `c-pdp__brand`, `c-pdp__brand-aside`, `c-pdp__eyebrow-link`, `c-pdp__badge` and `c-pdp-details__main` are gone from `product/view.phtml`; the grid children are `.c-pdp > div:first-of-type` and `:last-of-type`, the brand aside and badge are `[data-aside]` and `[data-badge]`. The band's `c-pdp-band__*` children become one class each, `pdp-band-story`, `pdp-band-eyebrow`, `pdp-band-note`, `pdp-band-links`, `pdp-band-link`, `pdp-band-number`, `pdp-band-copy` and `pdp-band-arrow`, and `c-pdp-band__current` becomes `[data-current]`. The band block is CMS content, so stored band markup (seeds and live blocks) must be re-classed to match, or it loses its band styling. The grid-tile columns variant is scoped to the same classes, so other tile blocks are untouched. A skin or e2e spec that selects a removed class must select the new one.
- **PDP info panels single class.** The profile, highlights, brand spotlight, key facts and grouped specs lose their `__` child classes. Children unique by element are styled by position: `.c-profile > dl`, `.c-highlights > h2|p|dl|div|a`, `.c-brand-spotlight > img|div`, `.c-specs-group > summary`, and each fact wrapper is `.c-facts > div`, each spec row `.c-specs > div`. The rest become one class each: `profile-heading`, `profile-eyebrow`, `profile-title`, `profile-caption`, `profile-chips`, `brand-spotlight-eyebrow`, `brand-spotlight-range`, `specs-group-title` and `specs-group-count`. All five are template markup, not CMS. A skin that selects `.c-facts__item` or `.c-specs__row` must select `.c-facts > div` or `.c-specs > div`; the construction skin does.

### Removed

- **`components/passkey.css`.** The passkey login and account styling now ships as `css/nft.css` in Nebula_Passkey (Nebula-Suite/nebula-admin), linked by the module asset contract. Needs a Nebula_Passkey release that contains the file; without it NFT renders the passkey surfaces with Luma styling.

### Added

- **Product cards take an optional `srcset` and `sizes`**. `partials/card-media.phtml` emits both only when non-empty, and the three card variants and the catalog widget grid pass `getData('srcset')` and `getData('sizes')` from the image block. With neither set the markup is unchanged, so Free is untouched; Nebula Image (Pro) fills them from its `ImageFactory` plugin. The swatch-bound card also binds `:srcset="cardSrcset"` and `nftConfigurable` clears it while a variant image shows, because a static srcset would otherwise win over the swapped `src`.

First release. The NFT ("No-Legacy Frontend Theme") storefront theme for Magento 2: templates, layout XML,
CSS, and TypeScript/Alpine bundles, built with Vite from the package's own `web/` project.

### Changed

- **Header batch on single classes.** The mini cart, account menu and downloadable link rows lose their `__` child classes: children are styled by element, `[data-section]` (`status`, `labels`, `actions`, `subtotal`, `buttons` in the mini cart) or position under `.c-minicart`, `.c-account-menu` and `.c-dl-row`. The stacked header's manifest slots are now `header-stacked-utility`, `-band`, `-logo`, `-input`, `-actions`, `-nav` and the search wrapper `header-stacked-search`; its bar, service link and secondary controls have no class. A skin or child theme that overrides a slot or targets a removed class must follow. No shipped skin does.
- **Home hero, features and promo single class.** `home/hero.phtml`, `features.phtml` and `promo.phtml` drop the BEM children (`c-hero__inner`, `__eyebrow`, `__title`, `__lede`, `__actions`, `__cta`, `__art`, `__copy`, `c-features__title`, `__list`, `__item`, `__icon`, `__name`, `__text`, `c-promo__panel`, `__icon`, `__copy`, `__title`, `__text`, `__cta`). The hero elements are styled by position under `c-hero`. The built-in features heading and list, and the promo panel, are now `c-features-title`, `c-features-list` and `c-promo-panel`; their inner elements are styled by position, and CMS block content (`nft_home_features`, `nft_home_promo`) is not styled by these rules. A skin or Pro preview that targets a removed class must select the element or the new class instead.
- **Stacked header on a component.** `variants/header/stacked.phtml` and its manifest's class slots name `components/header-stacked.css` elements instead of Tailwind utilities, and the `.nft-header-stacked-nav` rules moved from `layout.css` into the component. The template still puts `.nft-header-stacked-nav` on the menu row, and `@container` and `max-w-7xl` on the band (`max-w-7xl` also on the utility bar), outside the class slots, so skins that select them (Construction) keep working. A child theme that overrides the manifest `classes` keeps working. The menu toggle now uses `.header-action` as in the other headers, so it is 4px smaller below 30rem.
- **Footer info band and simple footer on semantic classes.** `footer-info.phtml` and
  `variants/footer/simple.phtml` drop their utility strings for `footer-info` and `footer-simple` components in
  `css/components/`, imported into `@layer components`. Rendering is unchanged.
- **Shipment items take component classes.** `Magento_Shipping::items.phtml` drops its Tailwind utilities for `shipment-head`, `shipment-link`, `shipment-scroll`, `shipment-items` and `shipment-tracking` (`components/shipment.css`, imported from `sales.css`). Skins that targeted the old utility classes on this template must target the new ones. Geometry is unchanged; the header and row dividers now draw in the border token (collapsed borders) instead of the default grey.
- **My Product Reviews detail page on semantic classes.** `Magento_Review::customer/view.phtml` drops its 41 utility tokens for `review-view-*` classes in `components/review-view.css`. Markup and output unchanged.
- **Share Wish List form is a single class component.** `Magento_Wishlist::sharing.phtml` drops its 44 utility classes for `wishlist-share` (`components/wishlist-share.css`) plus the shared `c-field`, `c-label` and `c-input`. Textareas pick up the shared control radius (4px instead of 6px).
- **Product reviews list on semantic classes.** `Magento_Review::product/view/list.phtml` drops 26 of its 28 utility tokens (`flow-*` spacing stays) for `review-list-*` classes in `components/review-list.css`. Markup and output unchanged.
- **Authored content layered.** `authored-content.css` keeps only the
  `nft-prose` defaults. Its `.c-*` components moved, rule order kept, into `css/components/` (`pdp-info`,
  `gallery`, `lightbox`, `pdp`, `gallery-stacked`, `panels`, `swatch`, `cookie-notice`, `toast-dismiss`), imported
  into `@layer components`, so a utility class now beats them. `layout.css` loose rules joined that layer. A child
  theme importing `authored-content.css` must import the same files. Nothing in the theme stylesheet is unlayered
  any more: `tokens.css` and `fylgja-knobs.css` sit in `base` after Fylgja (`--container-gap` is `!important` to beat Fylgja's
  unlayered default), `reduced-motion.css`,
  `contact.css` and the sidebar filter rules in `utilities`. The `--story-column-padding`
  token is gone (no skin, demo or Pro module set it).

### Added

- **Back/forward cache restore.** When a page comes back from the
  bfcache (`pageshow` with `persisted`), NFT reloads it after a login or logout, otherwise repaints the
  header sections from the cache and refetches them when stale or invalidated, re-syncs the form key,
  closes open dialogs, popovers, header disclosures and menus, clears toasts, and dispatches
  `nft-bfcache-restore` (`{ previousVersion, version }`) on `window` for modules with their own private
  data. Behind `nebula_nft/performance/bfcache` (default on, exposed as `bfcacheRestore` in the globals
  island). The server half (dropping `no-store`) is not part of NFT.
- **Find result groups.** The Find popover has a Pages group between Categories
  and Products, filled only when a module registers the `pages` source (Pro's CMS pages) and the island's
  `find.sections` names it. The search results page prints Nebula Find's `nebula_find_groups` child
  (matching categories and pages) next to the related search terms, above the products and on the page
  without results; without the module the child is absent and nothing changes.
- **Create account link hook.** The sign in page, the header account menu and the home promo panel
  share `Nebula\NftCore\ViewModel\CreateAccountLink`. By default `Registration::isAllowed()` decides
  whether the link shows, so a module that closes registration with a plugin hides it, and
  `Customer\Model\Url::getRegisterUrl()` is the target. A module overrides either from layout with
  `create_account_visible` or `create_account_route`, and keeps the block with `keptBlocks`.
- **Header actions slot.** The `nft.header.actions` container on `nft.header` renders its blocks in
  sort order between the account menu and the wishlist, in every header variant. A module attaches a block
  with `before`/`after` and keeps it through the layout strip with `keptBlocks`, so it no longer copies
  `header-actions.phtml`. An empty slot renders nothing.
- **Cart line label hooks.** The cart page renders the blocks of the new
  `nft.cart.item.labels` container once per line, and the mini cart shows the `labels` a module adds to a
  cart section line. Both are empty without such a module.
- **Card label slot.** Product cards draw labels in four corners of the image from a pool of
  `CardLabelProviderInterface` providers. The configured badge is the first provider and renders as before.
- **One search surface for the header.** The field and its results share one border, shadow
  and width. The Compact sheet is a 36rem card under the search icon with one product column; the Header
  wide panel drops from the header's bottom edge at its full width, its content aligned with the header's
  container. The field is a bare line with a search icon and a brand underline on focus. Results of an
  open field in the header row (Centered, Compact, Stacked) drop from the header's bottom edge at its full
  width too, instead of a card under the field. The header box positions every one of them.
- **Product page key fact tiles and stock line.** `product/view.phtml` renders the
  `c-facts--tiles` grid after the short description and a `c-stock-line` under the price when
  `key_fact_placement` and `in_stock_text` (nft-core) ask for them. Both default off.
- **Product details with a jump bar and a tabbed panel**. A third
  pdp-details variant, `jump-tabs`, leads the details with the jump bar and keeps Details and More
  Information as tabs in one boxed panel (`.c-pdp-details--panel`), the bar's first target. Each jump
  bar label can be set per section under Nebula NFT > Components. Nebula NFT > Catalog > Group
  Specifications groups the spec table by attribute group, each group a closed disclosure with its
  number of details (`.c-specs-group`). Both off by default.
- **Nebula Find search popover**. When the `#nft-globals` island carries a
  `find` key (Nebula Find enabled for the store), the header search becomes an ARIA 1.2 combobox over a
  sectioned listbox: popular searches on focus, then suggestions, categories and products from Find's
  endpoint. Down/Up (wrapping), Home/End on an active option, Enter follows it, the first Escape closes and
  the second clears, Tab leaves. A polite live region announces the count. Styled by `.c-find` with tokens
  only. Without the key the classic product dropdown is unchanged.
- **Sort on search results names its direction.** Search defaults to
  descending, so the first pick of Price or Name sorted high to low. Each sort option now carries
  `product_list_dir` (relevance descending, others ascending when coming from relevance, otherwise the
  current direction), and the direction toggle is hidden while sorting by relevance. The search term and
  filters stay in every sort link, as before.
- **Optional badge over product card images.** `partials/card-media.phtml` takes a `badge` text and
  draws it in the top corner of the image (`.c-card__badge`), from listing, widget and content slider
  cards alike. A skin restyles it through `--card-badge-bg`, `--card-badge-color`,
  `--card-badge-radius`, `--card-badge-size` and `--card-badge-inset`. Unconfigured cards render as
  before.
- **Skin option for packshot product images.** A skin flag `product-media: packshot` fits product card
  and PDP gallery images whole (`contain`) and, in light mode, multiplies them onto the tinted media
  box so a white photo ground disappears. Unset, images render as before.
- **Skin tokens for text selection.** `--selection-bg` and `--selection-fg` colour `::selection`;
  unset, the system highlight stays.
- **Skin token for the page container width.** `--container-page` (default `80rem`) drives every
  `max-w-7xl` container, the two column layout and the bundle bar, so a skin can widen the page.
- **Skin options for the newsletter band.** The band reads `--newsletter-band-*` tokens for its
  background, colours, eyebrow colour and weight, heading and text size, form width, control height, input
  colours, button colours, size and arrow. The flag `newsletter-band: centered` stacks copy and form in one centred column.
  Its eyebrow no longer has to stay `--color-primary`, which was unreadable on a primary band. Unset, the
  band renders as before.
- **Eyebrow letter spacing from a skin token.** The hero, brand spotlight, profile, PDP band, newsletter band,
  cart, linked strip and contact eyebrows read `--eyebrow-letter-spacing`, the token the Pro eyebrows already
  use. Each keeps its own literal as fallback, so the default skin renders unchanged.
- **Skin option for the home hero overlay (#PR).** `.c-hero` reads `--hero-overlay` as its top
- **Skin option for the home hero overlay.** `.c-hero` reads `--hero-overlay` as its top
  background layer, in place of the on-primary glow, so a skin can lay its own gradient over the
  brand panel. Unset, the hero renders as before.
- **Skin token for text on the secondary colour.** `--color-on-secondary` (default `#ffffff`,
  7.56:1 on the default secondary) pairs with `--color-secondary`. The midnight skin sets it and
  darkens its secondary to `#585be8` (5.15:1 with white; the old `#6366f1` gave 4.47:1).
- **Skin token for text on the tertiary colour.** `--color-on-tertiary` (default `#111827`) pairs
  with `--color-tertiary` so a tertiary fill, such as the Nebula CMS highlight button, stays readable.
- **Skin options for the header and footer wordmark.** A skin flag `header-logo: wordmark`
  turns the centered header's text logo into a two line wordmark: the first word in the heading font
  (`--wordmark-size`), the rest a small tracked caption (`--wordmark-caption-size`,
  `--wordmark-tracking`). Flag `wordmark-ornament: sparkle` adds a glyph beside it, coloured by
  `--wordmark-ornament-color`. `--footer-wordmark-color` colours the footer wordmark (default
  `--color-fg`). Unset, all render as before.
- **Skin selectable PDP and grid tile layouts.** Key facts take `--facts-columns`,
  `--facts-column-gap`, `--facts-row-gap`, `--facts-item-display` (set `grid` to box each fact),
  `--facts-item-gap`, `--facts-item-padding`, `--facts-item-border`, `--facts-item-bg` and
  `--facts-label-size`, `-weight`, `-tracking`, `-transform`. The details row takes
  `--pdp-details-padding`, `--pdp-details-border-width` (top rule by default, `1px` boxes it), `--pdp-details-bg`, and the brand spotlight inside
  it `--pdp-spotlight-gap`, `-padding`, `-border`, `-radius`, `-bg`, `-media-radius` and
  `-body-padding`. A skin flag `grid-tile-band: columns` lays a band block in a full row grid tile out
  as a story panel beside its links, then in four columns from a 62rem tile. Unset, all render as before.
- **Linked strip heading row.** `product/list/linked.phtml` renders the eyebrow and category
  link a strip's block offers (the same category strip). A strip with an eyebrow gets the larger
  section heading in the heading font; one without keeps the compact heading. Styled by
  `components/linked.css` (`.linked-head`).
- **Nebula Content product slider uses the listing card.** The theme overrides
  `Nebula_CmsFrontend::component/product-slider.phtml` and renders the slider's products through the
  category card, so they carry the brand, chips, size and the skin's buy button. The add to cart toggle
  maps onto the card's buttons; rating, wishlist and compare have no listing card counterpart.
- **Brand line text on the product page.** The buy box brand line shows the
  Nebula NFT > Catalog Brand Line Text at its end, opposite the brand, as `.c-pdp__brand-aside`.
  A skin restyles it with `--pdp-brand-aside-weight`, `-tracking`, `-transform` and `-color`. With
  the setting empty the brand line renders as before.
- **Empty cart image split.** With an image set, `cart/empty.phtml` renders the block as a split
  card: image above the copy on small screens, beside it from 48rem. No image keeps the centred block.
  Styled in `cart.css` on tokens.
- **Cart header and empty cart containers.** `nft.cart.header` sits above the cart heading and
  `nft.cart.empty` replaces the empty cart message when it renders anything. A module or CMS block can
  fill either; their default blocks (`nft.cart.eyebrow`, `nft.cart.empty.default`) render the
  Nebula NFT > Cart settings and nothing when those are empty, so an unconfigured shop renders as
  before. Styled by `components/cart.css` (`.cart-eyebrow`, `.cart-empty`) on the theme tokens.
- **Opt in visible labels on the cart page's Edit and Remove.** The buttons stay icon only by
  default. A skin shows the text by setting `--icon-btn-label-display: inline`,
  `--icon-btn-labelled-inline-size: auto` and `--icon-btn-labelled-padding-inline: 0.5rem` (also
  `--icon-btn-label-size`, `--icon-btn-labelled-gap`). The accessible name is unchanged and starts
  with the visible word.

### Fixed

- **A capped filter option or swatch is a button, not a link**. It was an
  anchor with `role="link"` and no `href`. It is now a `<button type="button" aria-disabled="true">` that
  stays focusable and points at the cap hint with `aria-describedby`.
- **The home page keeps one h1**. The hero heading drops to an h2 when the
  home content prints its own h1, such as a banner with `headline_tag` h1.
- **The password show/hide toggle is reachable by keyboard**. It sits in the
  natural tab order after the input and shows a focus ring.
- **Category pages with a Yes/No filter no longer crash with Nebula Find installed**
 . The layered navigation and swatch templates use Find's toggle links only
  when Find is active (module enabled, flag on) and keep core's links otherwise.

- **CMS pages had no heading, and the 404 page had no h1.** Core hands a CMS page's content
  heading to the `page.main.title` block, which the base layout reset strips, so the heading was
  dropped. CMS pages now add that block back, and the 404 page reads "Whoops, our bad...". The
  homepage leaves it out, because its hero carries the h1.
- **My Product Reviews "See Details" opens an empty page.** The base layout reset strips the
  core review detail block, and the theme never added it back. NFT now ships `review_customer_view`
  with its own template: product, the customer's rating votes, the review text and a back link.
  `etc/view.xml` gains core's `customer_account_product_review_page` image (285px) so the product
  image is not a broken placeholder.
- **Layered navigation shows no list bullets or numbers on the Fylgja skin.** The sidebar is
  now a `<nav>`, so Fylgja base drops the markers from every filter list by default, and the filter
  options are a `<ul>` rather than an `<ol>`.
- **A filtered tile no longer leaks into the unfiltered listing.** Magento repaints a
  configurable tile in the filtered colour, but the tile's block cache key ignored the filter, so an
  Orange tile cached under `?color=` could be served on the plain category page. The key now
  carries the child that core's swatch plugin actually resolved for the tile, so every value that
  repaints to the same child shares one entry and one that repaints nothing shares the unfiltered
  entry. A listing without such a filter in its query string runs no extra query.

- **Recently viewed and recently compared show the right price in the current currency.**
  The strips recorded `getFinalPrice()` as formatted text, so a dynamic bundle or grouped product
  showed €0.00, and a card kept the currency the shopper had when they saw the product. A record
  now keeps the lowest and highest price in the base currency, and the page showing the strip
  formats it with its own rate, labelled the way core's widget does: "From … To …" for a bundle
  with a range, "As low as:" for a configurable, "Starting at" for a grouped product. Records
  from before the change keep their old text until they age out.
- **A missing bundle or link choice is said once.** A refused add to cart showed the
  summary's "1 required choice left" and the generic "Please select all required options." line
  together; the summary line now carries it alone, and focus still moves to the choice. The link
  picker's "Select all" stays hidden without JavaScript, where it could not tick anything.
- **Downloadable links are a card picker, and a required link is checked before add to cart.** Nothing stopped add to cart without a link, so the shopper only learned from the
  server's error after the page reloaded. Links now render as cards in the bundle configurator's
  style, with the price change ("+ €5.00", or "Included" when links are sold together), a Sample
  button that opens in a new tab, and the shared selection summary
  (`Magento_Catalog::partials/selection-summary.phtml`, now also used by the bundle). Submitting
  without a link is refused and focus moves to the first link. "Select all" follows links ticked by
  hand, and no label points at a checkbox that is not rendered. The native `links[]` form fields
  stay underneath, so the page still works without JavaScript.
- **Guest and print order pages had no order number heading.** Those pages have no
  account shell, which is where the theme adds the page title, so a printed order began at the
  date line. The guest order, invoice, refund and shipment pages and the print handle now pull in
  one title block (`nft_order_page_title`), which shows the "Order # …" title the controller sets.
  It has its own name: under `page.main.title` it never rendered, because core's reset layouts
  keep a reference to that name that merges first.
- **Guests could not look up an order, and guest and print pages were laid out wrongly.**
  The "Orders and Returns" page had no form: the base layout reset strips core's guest form
  block, and it is re-added with a theme form (order number, billing last name, and email or
  billing ZIP code). Guest and print order pages now sit in the page container instead of
  touching both edges. Print pages drop the site header, footer and breadcrumbs, as core's
  print handle does, and hide the order actions. The order view's back link is core's own
  ("View Another Order" for a guest, "Back to My Orders" for a customer). Reorder is a POST form
  on the guest or customer route: core's reorder actions take POST only, so the old link
  reordered nothing.
- **An order's invoice and refund pages, and the invoice, shipment, refund and order print pages
  for guests, rendered empty.** The base layout reset leaves those eleven handles bare. One
  template now renders each: the documents with their lines, chosen options, totals, tracking
  numbers and comments, a link back to the order, the order's document tabs, and print links. A
  bundle priced per selection lists its choices as rows with their amounts, as core does. The
  existing shipment page gains the same tabs, and the guest order view's Print button now opens
  the guest print page instead of the customer one.
- **The order view listed only variant and bundle names.** It now lists every chosen option, as
  the success page does: custom options, downloadable link titles, and each bundle choice with its
  option label and price. The customer and guest views link to the order's invoices, shipments and
  refunds when it has any; the print page shows the options without the tabs.
- **A typed option value holding angle brackets showed empty in the minicart.** A text option
  typed as `<b>` arrives raw in Magento's plain `print_value`, and stripping tags from it removed
  the whole value. The plain value now only has its entities decoded; only the formatted value is
  stripped.
- **The minicart listed no item options.** Each line now shows what was chosen, from the options
  Magento already puts in the cart section, as text (a file option shows its name, not its link).
- **Grouped products read "Starting at€14.00".** Core's grouped price template joins the label and
  the amount with nothing between them, outside the price component that spaces them. The label now
  renders inside it, like "As low as".
- **A cart of downloads or virtual products showed "shipping €0.00".** The cart listed every total
  unconditionally. Like core, it now shows the shipping line only once a shipping method is chosen,
  which a virtual cart never has.
- **Decimal quantities were cut to whole numbers.** A product set to "Qty Uses Decimals" could not be
  bought as 1.5: the product page and cart fields only stepped in whole numbers, and every quantity
  (cart, grouped rows, multishipping, checkout summary, success page, order view, shipment items)
  was printed through an integer cast, so updating the cart turned 1.5 into 1. Fields now take
  decimals for exactly those products, and quantities print as stored (2, 1.5).
- **Cart Edit links follow Luma.** A simple or virtual product with custom options had no Edit link,
  so its options could not be changed from the cart. A grouped product's line linked to its hidden
  child and offered an Edit that failed. Each line now links to the grouped product for a grouped
  item, and offers Edit whenever its own product is visible in the catalog, whatever its type.
- **Configurable "Only N left" counted the wrong stock.** It read the legacy stock item, which on a
  multi-source shop ignores reservations and other sources, and cut decimals (2.5 showed as 2, 0.5
  not at all). It now shows what core's own block shows, from the same count as the bundle cards:
  the salable qty with MSI, and without MSI nothing at zero stock even when backorders are allowed.
  A failing MSI lookup is logged instead of silently falling back to the higher number.
- **Configurable product page, four Luma behaviours.** With "Display Out of Stock Products" on, an
  out-of-stock variant could be picked and then failed at add to cart; it is now shown but cannot be
  chosen, like Luma. A variant is preselected from the URL (`?color=49`, `#93=49`) on the product page.
  A variant on special shows its regular price struck through, custom option surcharges included. Editing a cart line says "Update Cart"
  instead of "Add to Cart".
- **The bundle product page is a picture configurator.** Every option is a fieldset of cards, one per
  product, with a thumbnail (or tinted initials when the product has none), its price or price change,
  its first tier price and a stock line in words ("Only 3 left", "Out of stock", the input then
  disabled). Drop-down and radio options are single-choice cards, checkbox and multiple select options
  multi-choice cards; each card is a real input, so the page works by keyboard and without JavaScript
  and posts Magento's own cart fields. A summary lists what is chosen with the running total and the
  number of required choices left, beside the cards on a wide buy box and as a bottom sheet on a narrow
  one; add to cart reads as unavailable until they are answered, and a refused submit moves focus to
  the first unanswered option. Fixes on the way: a quantity field no longer keeps the previous
  choice's quantity (which multiplied into a wrong total), shows only when the chosen product allows a
  change, and keeps decimals; an optional option edited from the cart no longer shows "None" and the
  saved choice both checked.
- **Custom options never rendered on the product page**, so a product with a required option could not
  be bought at all. All ten Magento option types now render (text field and area, file, drop-down,
  radio, checkbox, multiple select, date, date and time, time) with required state, the price of each
  option or value, the character limit, and the file extension, image size and upload size rules. The
  controls post Magento's own field names, so the native add to cart works without JavaScript, and
  editing a cart line restores what was chosen. `nftCustomOptions` shows the live price, or hands the
  surcharge to the configurable, bundle or downloadable component when one owns the price.
- **A configurable cart line dropped its custom options**; it now lists them after the variant.
- **Related, up-sell and cross-sell products were shown nowhere.** The product page now shows the
  up-sell and related products the merchant linked, and the cart shows the cross-sells, each as a
  strip of the same cards the category grid uses (swatches and add to cart included). They come from
  Magento's own Related, Upsell and Crosssell blocks, so link positions, limits and the exclusion of
  products already in the cart behave as in Magento. A strip with no links renders nothing.
- **Tier prices were shown nowhere on the storefront.** The product page now lists them under the price
  in Magento's own words ("Buy 3 for $10.00 each and save 17%"), for a configurable product per chosen
  variant (from the tiers Magento already puts in its variant data), and on each row of a grouped
  product. A tier that saves nothing does not claim a saving. Bundle tiers are a discount rather than a
  unit price and are not shown yet.
- **A missing companion package degrades instead of 500ing the storefront**. The
  `Siteation_StoreInfo*` layouts named external view models as `xsi:type="object"` arguments,
  which die at layout argument resolution when the class is missing, and the payments layout
  reached into `siteation/magento2-icons-payment`, which nothing in the stack requires. All
  five layouts now inject NftCore's always-present `OptionalViewModel`, and the templates
  resolve the real view models through it, rendering nothing when one is absent. This also
  covers version skew: a renamed or relocated view model in any StoreInfo package now costs
  the block, not the store.

### Changed

- **Header dropdowns and the mobile menu are popovers.** The list, grouped, More and departments
  panels and the mobile panel are auto popovers anchored with CSS anchor positioning, so the browser keeps
  one open at a time, light dismisses them and closes them on Escape. The mobile toggle opens its panel
  with `popovertarget` under the header's `[data-nav-anchor]` box. Full width panels (mega, cards, the
  megamenu and shop panels) keep `x-show`, so the header stays visible above them. `nftNavigation` keeps
  hover intent (a short close delay), Tab out, focus return on Escape and `aria-expanded`; `toggleMobile()`
  and `closeMobile()` are gone, and `mobileOpen` now mirrors the popover.

- **Root custom properties in a `<style>` tag.** `partials/theme-head.phtml` renders the skin and
  brand-colour custom properties as one `:root{…}` `<style>` after the stylesheets, through `$secureRenderer`,
  instead of nft-core putting them in a `style` attribute on `<html>`.

- **Header variants `clean`, `compact` and `stacked` rewritten from a written spec**. Same
  keys, so stored config keeps working. Each reads its restylable classes from the `classes` slots
  in its manifest (`header`, `band`, `logo`, `nav`, `actions`, plus `row` and `search` where they
  apply); the manifests no longer name an outside source. `compact` and `stacked` show a search
  input from `xl` and keep the search icon below it (`header-actions` takes `search_toggle_class`).
  Source and tab order is logo, menu, search, actions in all three. `stacked` paints its menu row
  edge to edge with `.nft-header-stacked-nav`; the unused `.nft-header-compact` grid is gone.

- **Swatch sizes come from view.xml.** Swatch chips on the product page, listing tiles and
  layered navigation are drawn at the theme's `swatch_image` size and the hover preview at `swatch_thumb`,
  the same two Magento_Catalog image ids core resizes swatch images to. NFT declares 36×36 and 80×80, so
  nothing moves by default; a child theme changes both the files and the chips in its own view.xml. Tiles
  and layered navigation draw a compact chip, scaled by `--swatch-compact-scale` (default 0.78, so 28px).

- **Swatch chips render through one `.c-swatch` component**. The PDP/card picker
  buttons, the listing card's static dots and the layered-nav filter chips share one authored,
  token-consuming chrome; selection and unavailability are `is-selected` / `is-muted` state classes
  instead of Alpine-assembled `ring-*` utility strings, so a skin needs no ring vocabulary to render
  them. The layered-nav chips traded their 1px inset border for the picker's 1px outset ring, a
  visual unification of the two surfaces (chips read up to 2px wider, spacing unchanged).

- **The homepage hero now follows the admin brand colour.** It used to be a hard-coded dark panel
  (`gray-900`) that the brand override could not reach. It is now a `.c-hero` brand panel consuming
  `--color-primary` and `--color-on-primary`. On the default brand nothing moves (the old colour equals
  the default primary), but **a store with a brand override set will see its homepage hero recolour to
  the brand after this update.** That is the fix, stated as the behaviour change it is. The order-success
  badge, the Login-as-Customer notice, the order-cancel buttons and the PDP low-stock note similarly moved
  from hard-coded palette values onto the `--color-success`, `--color-warning` and new `--color-error-fill`
  tokens, and now adapt to colour mode; their default-brand rendering is unchanged by design.

### Added

- **Newsletter band above the footer.** `Magento_Newsletter::band.phtml` in `nft.footer.above`:
  eyebrow, heading and blurb beside the shared subscribe form, with an optional consent note. Off until
  `nebula_nft/newsletter_band/enabled` is set; while on, the small form inside the simple, columns and
  mega footers is hidden. The subscribe partial takes `input_id` and `show_heading`.
- **Product card brand, chips and size.** `partials/card-fields.phtml` renders the optional
  brand line above the card name, and the attribute chips (a list, each with a visually hidden
  label) and size line below it, in `product/list/card.phtml` and the catalog widget grid. Styled
  by `.c-card__brand`, `.c-card__chips`, `.c-card__chip` and `.c-card__size` in
  `web/css/components/card.css`, which a skin restyles through `--card-brand-*` and
  `--card-chip-*`. Unconfigured cards render as before.
- **Cart delivery row.** When enabled, the cart's Order Summary shows a Delivery row between the subtotal and
  tax while no shipping method is chosen, through `CartConfig` on `checkout.cart`. It uses the same
  markup as the other totals rows, so every skin styles it.
- **Product profile panel.** `product/view/profile.phtml` renders the nft-core profile panel at
  the end of the buy box column, styled as `.c-profile` in `authored-content.css` from the shared
  colour and radius tokens. A skin that overrides `product/view.phtml` must keep the
  `getChildHtml('profile')` call, or the panel is dropped.
- **Category subcategory nav and grid tile.** `catalog_category_view.xml` places
  `nft.category.subcategories` in `columns.top` after the category description (full width under the hero), and `product/list.phtml` puts
  the `grid_tile` CMS blocks in a full width `<li class="nft-grid-tile">` pinned to grid row R,
  one lower when the promo band has that row; row 1 sits above the first card. A listing too short
  to fill the rows above gets the tile after its last row. Further blocks sit in
  `<template>` elements for the rotation. Both come from `magento2-nft-core` and are off until enabled.
- **Product highlights panel.** `product/view/highlights.phtml` renders the panel between the
  buy box and the details tabs, styled as `.c-highlights` in `authored-content.css`. A skin restyles it
  through `--highlights-bg`, `--highlights-border`, `--highlights-padding`, `--highlights-heading-size`,
  `--highlights-title-font` and `--highlights-title-size`.
  A skin that overrides `product/view.phtml` must keep the `getChildHtml('highlights')` call, or the panel
  is dropped.

- **Colour and image swatches preview on hover.** Hovering a colour or image swatch on the
  product page, a listing tile or in layered navigation shows the fill at 5rem with its label, in
  place of the browser's own title tooltip. Only a pointer that can hover gets it (`(hover: hover)
  and (pointer: fine)`), so a tap on a touch screen chooses as before. The preview is hidden from
  screen readers, which already hear the swatch's name. It is CSS only.

- **A partial choice shows what it will cost.** Once some but not all options are chosen on a
  configurable product page, the price shows the cheapest matching variant. The "As low as" label
  shows only while the matching variants differ in price. A full choice shows that variant's own
  price, as before. Dropdown (non-swatch) options carry their price difference, as in "M (+$2.50)":
  the cheapest variant with that option against the cheapest variant overall. As in core's
  `configurable.js`, choices already made on the other options narrow both sides.

- **Extensions can follow a configurable choice.** Every change to what the shopper has
  chosen on a configurable product dispatches `nft-configurable-selection-changed`, clearing an
  option included. The detail names the product, the changed attribute, the whole selection and the
  child product it resolves to (`null` until the choice is complete). Typed in `nft.d.ts`.

- **A tile's choice travels to the product page.** A colour or size picked on a listing tile
  goes into its product link (`?color=56`), so the product page opens with that choice made.

- **A filtered listing preselects the filtered colour on every tile.** On a category or search
  page filtered by a swatch attribute (`?color=56`), each tile that offers that option shows it
  chosen, and its link carries it to the product page. Tiles fetch nothing extra: Magento already
  paints the tile image in the filtered colour.

- **The chosen swatch is named after its attribute.** On the product page a swatch attribute's
  label reads "Color: Red" once a colour is chosen, and just "Color" before. The value is hidden from
  screen readers, which already hear the checked radio. Listing tiles are unchanged.

- **Bundle option description and picture.** Where Nebula-Admin stores a description or a
  picture for a bundle option, it shows under the option's name in every layout (in the left column
  of layout B's rows, at the top of a layout C step). The description is plain text with its line
  breaks kept. Without Nebula-Admin the keys are absent and nothing extra renders.

- **Swatches read as a radio group.** Each swatch group is a `radiogroup` of `role="radio"`
  buttons: `aria-checked` says which is selected and `aria-disabled` which is unavailable. A group is
  one tab stop (the selected swatch, else the first available one), the arrow keys, Home and End move
  and select as radios do, and an unavailable swatch is never a tab stop and is skipped by the
  arrows. Clicking the selected swatch again, or pressing Space or Enter on it, keeps it selected;
  it used to clear the choice. A swatch counts as unavailable only when no buyable variant has it. One
  that clashes with a choice on another attribute stays clickable and picking it clears that choice,
  so a product with gaps in its range never locks the shopper in.

- **Bundle layout C: numbered steps beside a sticky gallery.** Each option is a step. One is
  open at a time; a finished step folds to one line with what was chosen and "Change", and picking
  a card in a pick-one step opens the next unanswered required step. The total, a status line, the
  product qty and Add to Cart sit under the steps, with no floating panel. Every step is rendered
  open, so without JavaScript all cards show and the form posts as before. Add to Cart with a
  required step folded opens that step and moves focus to it.

- **Bundle layout B: a hero, then a full-width builder.** A card beside the gallery holds the
  total, how many required choices are made, the product qty and Add to Cart. Below both columns,
  "Build your set" shows one row per option, its name on the left and up to five cards across; on
  a phone each option is one swipeable row. Once the hero card scrolls away a slim bar at the foot
  repeats the set, the total, the qty and Add to Cart, and the page reserves its height. The bar's
  qty posts nothing and mirrors the real one, so the cart receives one `qty`. The buttons post with
  the form through their `form` attribute, so the page works without JavaScript.
- **Bundle layout A: the set under the gallery.** The summary, product qty and Add to Cart
  sit in a "Your set" panel under the gallery, pinned together beside a four-across grid of
  choices. On a phone the panel is a bar fixed to the foot of the screen, and the page is padded so
  it never covers a card. The qty and button post with the form through their `form` attribute, so
  the page still works without JavaScript. This is the default, so every existing bundle page
  changes on upgrade. Once every required choice is made the panel says "All required choices made",
  and the phone bar "Set complete, tap for details". One live region speaks both that and the
  choices left, on every width; a bundle with no required options says neither. A piece a fixed-price bundle includes at no
  cost reads "Included" in the summary, as it does on its card. `.c-pdp` names the resolved layout
  in `data-bundle-layout`.

#### The theme

- **A no-legacy storefront.** No parent theme, and no RequireJS, KnockoutJS, jQuery or LESS on any
  storefront page. Interactivity is Alpine's CSP build under a strict `script-src`. A "no-legacy canary"
  test asserts the shipped HTML contains none of `require.js`, `requirejs`, `jquery`, `data-bind`, `.less`
  or `knockout`.
- **Vite build** producing content-hashed ES-module bundles and a manifest, with per-page entries and a
  hot-module-reload dev mode.
- **A design-token contract.** `web/css/source/tokens.css` holds engine-neutral `:root` custom properties
  (colour, size, radius, font, shadow, `light-dark()` pairs, oklch with hue/chroma knobs), imported into
  Tailwind via `@theme inline` so the CSS framework no longer owns the values.

- **Three-level header navigation on every menu variant.** `inline`, `left`, `megamenu` and `shop` all
  render top level, children and grandchildren, from a category tree or from a Nebula Menu Manager menu.
  Each template asks `getMenuTree()` for the depth it draws, so depth and markup cannot drift apart. In
  `inline` and `left`, an item whose children have children of their own opens a grouped panel (child as
  heading, its own list beneath, wrapping into columns) instead of the flat dropdown; an item that stops
  at two levels keeps the flat dropdown unchanged.

- **A menu heading is not a link.** A menu item authored with no target (a Nebula `label`, the
  type for a heading that only opens a dropdown) renders as a heading rather than an anchor with
  an empty `href`, which would resolve to the current page. A top-level one renders as a button,
  so its dropdown is still reachable by keyboard.

#### Two skins from one set of markup

- **The Tailwind default skin** and the **Fylgja skin** (a CSS-only bundle with zero Tailwind) render the
  same templates to the same computed styles. Selecting a skin is an admin setting, per store view.
- **Fylgja-native component adoption**: buttons on `@fylgja/base/btn-class-only`, plus `@fylgja/badge`
  (header count bubbles), `@fylgja/breadcrumbs` (CSS separator, no SVG), `@fylgja/card` (product cards,
  the eight header flyouts, panels), `@fylgja/input-group` (newsletter and coupon), `@fylgja/toast` (flash
  messages, with new `--color-{success,warning,error,info}` status tokens) and `@fylgja/form-extend`
  (native `:user-invalid` field errors across every form, with no JavaScript).
- **Nine authored UI components** that Fylgja does not provide, each shipped to both skins from one
  partial: **price**, **rating** (fractional star fill via `background-clip`), **avatar**, **pager**
  (`[aria-current="page"]`, zero JS), **nav / mega-menu**, **accordion** (native `<details name>` exclusive
  open, zero JS), **qty-stepper** (native number input plus a vanilla ± enhancement that disables at
  bounds), **tabs** (a same-name radio group with native arrow-key support and a stacked narrow fallback)
  and **tooltip** (`role="tooltip"`, `:hover` / `:focus-visible`, zero JS).

#### Storefront surfaces

- **Product page rebuild**: a container-query two-column media/buy-box layout, an aspect-locked gallery
  with a vertical thumbnail rail, a **native `<dialog>` lightbox** opened through `x-ref` (CSP-safe, with
  native top-layer, Escape and focus handling, showing the full-size original), a semantic `<dl>` "More
  Information" list built on CSS `subgrid`, and a key-facts block.
- **Authored-content prose layer**: `authored-content.css`, scoped to `.cms-content`, gives standard
  Magento WYSIWYG output token-driven headings, lists, links, tables, quotes and code, with a `ch` reading
  measure and fluid logical gutters. Applied to CMS pages, product descriptions and category descriptions.
- **Multishipping**, **product compare**, **cart coupon form**, client-side **recently viewed / compared**
  strips (FPC-safe), **login and account UX**, and Weee/FPT and MSI low-stock surfaces.
- **Committed Playwright e2e smoke suite** (home, PDP, search) asserting Alpine boots with zero `script-src`
  violations and zero page errors.
- **Cross-skin parity suite** (`npm run test:parity`), eight pages under both skins, diffing computed
  styles and geometry on structural selectors, store-gated and with a written `accepted-differences.json`.
  A skin is meant to look different; anything not listed as an accepted difference fails.
- **Skin coverage gate** (`npm run skin:parity`), measures what the Fylgja skin does not provide, using
  the **built CSS** as ground truth, with a PHPStan-style baseline that can only shrink.

### Changed

- **The Fylgja skin is a production skin.** It shipped labelled "preview, incomplete"; the measured gap was
  58 classes (87.1% coverage) and was closed to zero. Values were read out of the compiled default bundle
  rather than retyped, so the **default bundle is byte-identical** and a default-skin regression is
  impossible by construction. Verified across 64 computed-value checks and nine pages on both skins.
- **Breakpoints aligned**: Tailwind's `sm` moved 640px → 480px so both skins switch at the same widths.
- **Physical properties replaced by logical properties** across 24 templates and the theme's own CSS
  (`pl-*` → `ps-*`, `left-0` → `start-0`, `text-left` → `text-start`, `width` → `inline-size`, and so on).
  The theme is now RTL-ready.
- **Single-side block spacing migrated to modern CSS** across ~84 templates, `mt-*`/`pt-*`/`pb-*` and
  `space-y-*` replaced by token-driven logical spacing and Fylgja's `.flow`.
- **Layered navigation filters use native `<details>`/`<summary>`** instead of an Alpine collapse: no
  JavaScript, built-in accessibility, and they work with JS disabled.
- **Product grids use an intrinsic `auto-grid`**, so one grid shows 2 to 4 columns in a sidebar-constrained
  category and flows to 6 on full-width search, with no media queries.
- The content-scan safelist replaced the hand-maintained `tailwind-safelist.txt`.

### Fixed

- **An account email change is no longer reported as saved and then discarded.** `EditPost` restores
  the stored address whenever a post has no `change_email` flag, then saves the rest of the profile
  and reports success. The account form rendered a required, editable email input and never sent the
  flag, so a shopper who changed their address was told it worked and it had not: silent data loss
  with positive feedback. The form now derives the flag from the value, reveals the current-password
  field that `processChangeEmailRequest` requires for either an email or a password change, leaves
  ordinary profile saves free of any challenge, and keeps the submitted values on screen beside the
  controller's error when the password is wrong. The email input is served `readonly` and unlocked by
  Alpine, so a page where the flag cannot be derived offers no edit it could not carry out.
- **A failed reCAPTCHA load no longer locks the browser tab.** `loadApi()` memoises its promise, a rejected
  one included, and the submit handler's rejection path called `form.requestSubmit()`. The token field was
  still empty, so the listener re-entered, `getToken()` rejected instantly from the cache, and it re-submitted
  again, unbounded. This is reachable whenever the submit is **started by script** rather than by a person,
  which `passkey-login.js` does when it re-submits the login form. A per-form attempt guard now bounds it to
  two handler runs, and the form still submits so the server-side validator decides. The memoisation stays on
  purpose: it is what keeps a shopper on a blocked network from waiting out a network timeout on every
  submit.
  It fired whenever `api.js` could not load: an ad blocker, a privacy extension, a corporate proxy, a DNS
  failure, or any region where `google.com` does not resolve, on login, register, forgot password, contact,
  newsletter, review and send-to-friend, with the footer newsletter form present on every page.
  A figure of **51 handler runs from one user submit** appeared in the original report. It came from a model
  of the control flow in Node, which has no form in it, so it does not describe a browser. What a real click
  produced is the entry below.
- **A protected form no longer does nothing at all when reCAPTCHA cannot be reached.** Found while checking
  the fix above in a real browser rather than in a model of it. A form carries a *firing submission events*
  flag for the whole submission algorithm a click or an Enter press starts, and `requestSubmit()` returns
  silently while it is set. The rejection handler runs in a microtask, which is inside that window, so its
  re-submit evaporated: the shim cancelled the submit to fetch a token, the token failed instantly from the
  memoised rejection, and the button was then dead for the rest of the page with no navigation, no message
  and no error. The re-submit is now deferred to a task of its own, past the end of the algorithm. Measured
  in Chrome on a click-initiated submit: **one** submit event and no navigation before, **two** and a normal
  POST after, with the longest animation-frame gap at 15 ms.
- **`app.css` scanned no companion module templates, and the build could not tell.**
  `@source "../../../../../../../code/Siteation/**/*.{phtml,php}"` was seven levels up to
  `app/design/frontend/Nebula/Nft/`, correct until the theme moved into a package and resolving to
  nothing in either layout since. Tailwind ignores a glob that matches nothing without a word, so it
  scanned nothing and the build was byte-identical to one where the line had never been written. It only
  ever claimed vendor `Siteation` anyway, never Qoliber and never a third party; what a companion module
  needs reaches the bundle through the generated safelist and the generator's registrar-derived paths.
  Removed, and `tools/source-paths.mjs` now runs inside `npm run build` and fails on any hand-authored
  `@source` whose path resolves to nothing.
- **A whole class of missing-style defects, fixed at the root.** `@tailwindcss/vite` scans only files inside
  the Vite root, so a utility used **only** in a `.phtml` was purged from the shipped bundle, the CSS was
  simply absent in production while looking correct in source. The permanent fix is the content-scan
  generator in `nebula/magento2-nft-core`. The visible symptoms it had been causing:
  - **Colour swatch dots computed 0×0 on both skins, a shopper could not pick a colour.**
  - The PDP gallery showed thumbnails but no main image (the frame collapsed to zero height).
  - The PDP rendered as a single stacked column, putting price and Add to Cart below the fold.
  - PDP star ratings rendered as seven stars; PLP swatch chips ran together; the minicart flyout clipped
    "Checkout"; the login password toggle sat wrong; cart totals ran together as `Subtotal€74.00`.
  - PLP cards had ragged rows with the CTA unpinned; footer, header, menu and product-card **variant**
    templates were never scanned at all, so the shipping default footer was under-styled.
- **The checkout and minicart showed the parent (grey) image for a selected configurable variant.**
- **Escape closed nothing, site-wide.** The five header variants used a multi-statement Alpine expression,
  which the CSP build cannot parse, it threw on every Escape press. Replaced with a single method call.
- **The Fylgja skin had no dark mode**, and its page shell had two layout defects: the skin's universal
  reset clobbered Fylgja's gutter utilities so full-width pages ran edge-to-edge, and an un-reset UA
  `body` margin left a 16px inset.
- **Header dropdown chevrons collapsed to 0px wide on Fylgja**, making the nav 64px narrower at tablet and
  mobile. `@fylgja/base` clamps `svg` with `max-inline-size: 100%` where Tailwind's Preflight clamps only
  images and video; in an inline-flex context resolving to zero available width, the clamp won.
- The PLP toolbar never switched to a row, because an unlayered `:where(.flex, …)` rule beats any
  `@layer`-ed responsive utility. The same root cause affected the cookie notice and four multishipping bars.
- Both toolbar `<select>` controls ("Sort by", "Show") had **no associated label**.
- The engine's `body` line-height overrode the theme's rhythm, making every text block 6.7% taller;
  unclassed `<button>`s kept the UA's grey chrome; an unclassed `<select>` kept a hard-coded white
  background in dark mode.

### Removed

- The native checkout templates, TypeScript entry and layout override moved to
  `nebula/magento2-checkout`.
- 64 stray verification scripts were moved out of the Vite root, where they had been compiled into the
  shipped bundle.

### Security

- Strict, enforced `script-src 'self'` is verified by the e2e suite on every run. Templates use CSP-safe
  Alpine idioms throughout: bare `x-data` with JSON islands, no `x-html`, no Alpine expressions on
  `<iframe>` or `<script>`, and single-statement expressions only.

[Unreleased]: https://github.com/Nebula-Suite/nebula-frontend/commits/main
