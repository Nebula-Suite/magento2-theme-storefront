<?php

/**
 * Print the storefront path of a product the cart suites can add straight from its page.
 *
 * A crawl cannot tell: an out of stock product still renders the add form, and the add
 * then fails with a redirect and an empty cart. Magento's own salability answer can.
 * Only simple products without required options qualify, so a plain add needs no choices.
 *
 * Usage:  php find-salable-product.php <magento-root> [store-code]
 * Output: the product path on stdout, exit 1 when the store has none.
 */

declare(strict_types=1);

$root = $argv[1] ?? null;
$storeCode = ($argv[2] ?? '') ?: 'default';

if ($root === null || !is_file($root . '/app/bootstrap.php')) {
    fwrite(STDERR, "usage: php find-salable-product.php <magento-root> [store-code]\n");
    exit(2);
}

require $root . '/app/bootstrap.php';

$om = \Magento\Framework\App\Bootstrap::create(BP, $_SERVER)->getObjectManager();
$om->get(\Magento\Framework\App\State::class)->setAreaCode('frontend');
$storeManager = $om->get(\Magento\Store\Model\StoreManagerInterface::class);
$store = $storeManager->getStore($storeCode);
// Product URLs and salability are resolved for the current store; a CLI run has none.
$storeManager->setCurrentStore($store->getId());

$products = $om->create(\Magento\Catalog\Model\ResourceModel\Product\Collection::class)
    ->setStoreId((int) $store->getId())
    ->addStoreFilter($store)
    ->addAttributeToSelect(['name', 'url_key'])
    ->addAttributeToFilter('type_id', 'simple')
    ->addAttributeToFilter('status', \Magento\Catalog\Model\Product\Attribute\Source\Status::STATUS_ENABLED)
    ->addAttributeToFilter('visibility', ['in' => [
        \Magento\Catalog\Model\Product\Visibility::VISIBILITY_IN_CATALOG,
        \Magento\Catalog\Model\Product\Visibility::VISIBILITY_BOTH,
    ]])
    ->addAttributeToFilter('required_options', 0)
    ->setPageSize(200);

foreach ($products as $product) {
    if ($product->isSalable()) {
        echo parse_url($product->getProductUrl(), PHP_URL_PATH), "\n";
        exit(0);
    }
}

exit(1);
