# NFT Frontend Theme
![Nebula Theme](https://img.shields.io/badge/Nebula-Theme-0E6B68) ![Free](https://img.shields.io/badge/Edition-Free-1C6B45)

The NFT ("No-Legacy Frontend Theme") storefront theme for Magento 2: templates, layout XML,
Tailwind/CSS, and TypeScript/Alpine bundles, with a `web/` Node build. Part of the Siteation
NFT theme stack.

## Highlights

- **No legacy** on storefront pages, no parent-theme inheritance, RequireJS, KnockoutJS,
  jQuery or LESS. Pages start from a module layout strip and are composed from small JSON
  definitions that compile to standard Magento layout.
- **Vite build**: content-hashed assets + a manifest (kills the stale `static/version<N>`
  bug), per-page ES-module bundles, and a dev HMR mode.
- **Token / skin engine**: an engine-neutral design-token contract with admin-switchable
  **skins** and **variants** (header/menu/footer/card), a runtime brand colour, and light/dark
  mode, all per store view, no rebuild. Every skin uses one stylesheet (Fylgja on Tailwind v4), so a skin changes token
  values and component defaults, not the CSS.
- **CSP-safe by default**: a CSP-safe Alpine build under a strict, enforced `script-src 'self'`
  (FPC-safe inline-script hashing).
- **Modern CSS**: container queries, `subgrid`, intrinsic `auto-grid`, logical properties, and
  a small set of reusable token-driven UI components.

See the **developer + merchant docs** in `docs/` at the monorepo root for the full picture.

## Footer links

The `columns` and `mega` footers read their link columns and legal row from `siteation/magento2-storeinfo-menus`, which is optional. Install it with `composer require siteation/magento2-storeinfo-menus`, then run `bin/magento module:enable Siteation_StoreInfoMenus` and `bin/magento setup:upgrade`. Set the menus under Stores > Configuration > Siteation > Store Menus: the Legal menu becomes the bottom row, and About, Services and Custom 1 to 3 each become a column. The module's default menus link About us and Customer Service, which return 404 on a shop without those CMS pages, so each shop must set its own menus under that same admin path. Without the module the `columns` footer shows placeholder text.

## Install

Consumed via a Composer path repository as part of the NFT theme stack; it is not
installed standalone from a public registry.

## Docs

- Report site: `docs/nft-v2/`

## License

Free and open source under the dual [OSL 3.0](https://opensource.org/license/osl-3-0) and [AFL 3.0](https://opensource.org/license/afl-3-0) licenses. Copyright (c) 2026 Siteation. See [LICENSE](LICENSE).
