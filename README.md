# Nebula Storefront
![Nebula Theme](https://img.shields.io/badge/Nebula-Theme-0E6B68) ![Free](https://img.shields.io/badge/Edition-Free-1C6B45)

The Nebula Storefront ("No-Legacy Frontend Theme") storefront theme for Magento 2: templates, layout XML,
Tailwind/CSS, and TypeScript/Alpine bundles, with a `web/` Node build. Part of the Siteation
Nebula Storefront theme stack.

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
- **Modern CSS**: container queries, `subgrid`, an intrinsic card grid primitive, logical properties, and
  a small set of reusable token-driven UI components.

See the **developer + merchant docs** in `docs/` at the monorepo root for the full picture.

## Footer links

The `columns` and `mega` footers read their link columns and legal row from `siteation/magento2-storeinfo-menus`, which is optional. Install it with `composer require siteation/magento2-storeinfo-menus`, then run `bin/magento module:enable Siteation_StoreInfoMenus` and `bin/magento setup:upgrade`. Set the menus under Stores > Configuration > Siteation > Store Menus: the Legal menu becomes the bottom row, and About, Services and Custom 1 to 3 each become a column. The module's default menus link About us and Customer Service, which return 404 on a shop without those CMS pages, so each shop must set its own menus under that same admin path. Without the module the `columns` footer shows placeholder text.

## Line display hook

The cart and the order view (account, guest and print) print each line's name, unit price and row total from the item. A module that shows several items as one line (a kit, a configured set) can replace those three values without overriding the templates. Observe `nebula_storefront_line_display` in `etc/frontend/events.xml`:

```php
public function execute(\Magento\Framework\Event\Observer $observer): void
{
    $item = $observer->getData('item');       // quote item (cart) or order item (order view)
    $context = $observer->getData('context'); // 'cart' or 'order'
    $line = $observer->getData('line');       // DataObject: name, price, row_total
    if ($item->getData('my_kit_id')) {
        $line->setData('name', 'Starter kit');
        $line->setData('price', 49.0);
        $line->setData('row_total', 98.0);
    }
}
```

The transport arrives filled with what the template would show anyway: in the cart the amounts include tax when the store displays them that way, in the order view they are the order item's `price` and `row_total`. Set plain strings and numbers, not HTML; the template escapes and formats them. An empty name or a non numeric amount keeps the item's own value. Set `price` along with `row_total`, or the line still shows the item's own unit price. The cart's image alt text and its Edit and Remove labels use the same name.

## Install

Consumed via a Composer path repository as part of the Nebula Storefront theme stack; it is not
installed standalone from a public registry.

## Docs

- Developer docs: [`docs/developer/`](../../docs/developer/index.md)

## License

Free and open source under the dual [OSL 3.0](https://opensource.org/license/osl-3-0) and [AFL 3.0](https://opensource.org/license/afl-3-0) licenses. Copyright (c) 2026 Siteation. See [LICENSE](LICENSE).

## Source

> Read-only mirror of [frontend/src/magento2-theme-storefront](https://github.com/Nebula-Suite/frontend/tree/main/src/magento2-theme-storefront). Open issues and pull requests there.
