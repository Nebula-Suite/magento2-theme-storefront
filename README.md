# NFT Frontend Theme
![Nebula Theme](https://img.shields.io/badge/Nebula-Theme-0E6B68) ![Free](https://img.shields.io/badge/Edition-Free-1C6B45)

The NFT ("No-Legacy Frontend Theme") storefront theme for Magento 2: templates, layout XML,
Tailwind/CSS, and TypeScript/Alpine bundles, with a `web/` Node build. Part of the Siteation
NFT theme stack.

## Highlights

- **No legacy** on storefront pages — no parent-theme inheritance, RequireJS, KnockoutJS,
  jQuery or LESS. Pages start from a module layout strip and are composed from small JSON
  definitions that compile to standard Magento layout.
- **Vite build** — content-hashed assets + a manifest (kills the stale `static/version<N>`
  bug), per-page ES-module bundles, and a dev HMR mode.
- **Token / skin engine** — an engine-neutral design-token contract with admin-switchable
  **skins** and **variants** (header/menu/footer/card), a runtime brand colour, and light/dark
  mode — all per store view, no rebuild. Ships a Tailwind default skin and a Fylgja-engine skin
  that resolve the same markup.
- **CSP-safe by default** — a CSP-safe Alpine build under a strict, enforced `script-src 'self'`
  (FPC-safe inline-script hashing).
- **Modern CSS** — container queries, `subgrid`, intrinsic `auto-grid`, logical properties, and
  a small set of reusable token-driven UI components.

See the **developer + merchant docs** in the companion devdocs package
(`magento2-nft-devdocs/site/`, an Astro/Starlight site) for the full picture.

## Install

Consumed via a Composer path repository as part of the NFT theme stack; it is not
installed standalone from a public registry.

## Docs

- Knowledge catalog (OKF): [`../magento2-nft-devdocs/okf/index.md`](../magento2-nft-devdocs/okf/index.md)
- Report site: `docs/nft-v2/`

## License

Proprietary. Copyright (c) 2026 Siteation. All rights reserved. See [LICENSE](LICENSE).
