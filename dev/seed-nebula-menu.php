<?php

/**
 * Seed a Nebula Menu Manager menu whose labels CANNOT come from anywhere else, point the
 * store at it, and print what the caller needs to assert and to undo.
 *
 * The labels are invented ("Zephyr Lookbook", not "Women") on purpose, and it is the whole
 * point of this script. The obvious way to seed is `nebula-menu:populate:categories`, which
 * builds the menu from the category tree — and NFT's own navigation IS the category tree,
 * so a test against that menu passes identically whether the Nebula seam works or does
 * nothing at all. A label no category and no CMS page carries is the only assertion that
 * can tell the two apart.
 *
 * The tree is authored here rather than through the builder for the same reason the hero
 * seed uses empty data bags: content that arrives from an import or a fixture has been
 * through no editor, and that is the state most likely to break. It also exercises the two
 * shape traps the seam exists to handle — string node ids, and a level deeper than the
 * variant will draw.
 *
 * Usage:  php seed-nebula-menu.php <magento-root>
 *         php seed-nebula-menu.php <magento-root> --variant <name|->
 *         php seed-nebula-menu.php <magento-root> --cleanup <previous-identifier> [previous-variant|-]
 * Output: one line of JSON on stdout. Any other output is a failure.
 *
 * The menu variant is set and restored here rather than through `bin/magento config:set`
 * because a store that never chose a variant has NO row for it, and `config:set` cannot
 * express that — restoring by writing the default would leave the store configured where
 * it had been unconfigured, which is a change the test made and did not undo. `-` means
 * "no value", and the writer deletes rather than writes.
 */

declare(strict_types=1);

$root = $argv[1] ?? null;
$cleanup = ($argv[2] ?? '') === '--cleanup';
$variantMode = ($argv[2] ?? '') === '--variant';
$previous = $argv[3] ?? '';

if ($root === null || !is_file($root . '/app/bootstrap.php')) {
    fwrite(STDERR, "usage: php seed-nebula-menu.php <magento-root> [--cleanup <previous-identifier>]\n");
    exit(2);
}

/** The identifier this script owns. Never a store's real menu, so cleanup can delete it outright. */
const E2E_IDENTIFIER = 'nft_e2e_menu';
/** The CMS block behind the fixture's static_block node. Owned here, deleted on cleanup. */
const E2E_BLOCK_IDENTIFIER = 'nft_e2e_menu_block';
/** Inside the block's content and nowhere else, so finding it proves the CONTENT rendered. */
const E2E_BLOCK_MARKER = 'Zephyr Gazette Dispatch';
const XML_PATH_IDENTIFIER = 'nebula_menu/general/default_menu_identifier';
const XML_PATH_VARIANT = 'nebula_nft/components/menu_variant';
/** Where the store's real settings are parked while the fixture is in place. */
const XML_PATH_STASH_IDENTIFIER = 'nebula_nft/e2e/saved_menu_identifier';
const XML_PATH_STASH_VARIANT = 'nebula_nft/e2e/saved_menu_variant';
/** The variant row of the store view under test, parked the same way. */
const XML_PATH_STASH_STORE_VARIANT = 'nebula_nft/e2e/saved_store_menu_variant';

require $root . '/app/bootstrap.php';

$bootstrap = \Magento\Framework\App\Bootstrap::create($root, $_SERVER);
$om = $bootstrap->getObjectManager();
$om->get(\Magento\Framework\App\State::class)->setAreaCode('frontend');

// The Menu Manager is optional. Without it there is nothing to seed and the caller skips.
foreach (
    [
    'Nebula\MenuManager\Model\MenuFactory',
    'Nebula\MenuManager\Model\ResourceModel\Menu',
    ] as $required
) {
    if (!class_exists($required)) {
        fwrite(STDERR, "Nebula Menu Manager is not installed ({$required} missing)\n");
        exit(3);
    }
}

$menuFactory = $om->get('Nebula\MenuManager\Model\MenuFactory');
$menuResource = $om->get('Nebula\MenuManager\Model\ResourceModel\Menu');
$configWriter = $om->get(\Magento\Framework\App\Config\Storage\WriterInterface::class);
$scopeConfig = $om->get(\Magento\Framework\App\Config\ScopeConfigInterface::class);
$blockRepository = $om->get(\Magento\Cms\Api\BlockRepositoryInterface::class);
$blockFactory = $om->get(\Magento\Cms\Api\Data\BlockInterfaceFactory::class);

/** Load the seeded CMS block by identifier, or null. */
$loadBlock = static function () use ($blockRepository): ?\Magento\Cms\Api\Data\BlockInterface {
    try {
        return $blockRepository->getById(E2E_BLOCK_IDENTIFIER);
    } catch (\Magento\Framework\Exception\NoSuchEntityException) {
        return null;
    }
};

/** Load the seeded menu by identifier, or null. */
$load = static function () use ($menuFactory, $menuResource): ?object {
    $menu = $menuFactory->create();
    $menuResource->load($menu, E2E_IDENTIFIER, 'identifier');

    return $menu->getId() ? $menu : null;
};

/** Write a value, or delete the row outright when the value is `-` / empty. */
$writeConfig = static function (string $path, string $value) use ($configWriter): void {
    if ($value === '' || $value === '-') {
        $configWriter->delete($path);

        return;
    }

    $configWriter->save($path, $value);
};

$reinit = static fn () => $om->get(\Magento\Framework\App\Config\ReinitableConfigInterface::class)->reinit();

/**
 * The store view the suite browses, from NFT_E2E_STORE; 0 means the default scope is under test.
 * A demo store view carries its own variant row, which beats anything written at default scope.
 */
$storeCode = (string) getenv('NFT_E2E_STORE');
$storeId = $storeCode !== '' ? (int) $om->get(\Magento\Store\Model\StoreManagerInterface::class)->getStore($storeCode)->getId() : 0;
$connection = $om->get(\Magento\Framework\App\ResourceConnection::class)->getConnection();
$configTable = $connection->getTableName('core_config_data');

/** The variant saved at exactly the store view's scope, or `-` when it has no row. */
$storeVariantRow = static fn (): string => (string) ($connection->fetchOne(
    "SELECT value FROM {$configTable} WHERE scope = 'stores' AND scope_id = ? AND path = ?",
    [$storeId, XML_PATH_VARIANT]
) ?: '-');

if ($variantMode) {
    $variant = (string) ($argv[3] ?? '-');
    if ($storeId > 0) {
        $stashed = $scopeConfig->getValue(XML_PATH_STASH_STORE_VARIANT, 'default');
        if ($stashed === null || $stashed === '') {
            $configWriter->save(XML_PATH_STASH_STORE_VARIANT, $storeVariantRow());
        }
        $configWriter->save(XML_PATH_VARIANT, $variant, 'stores', $storeId);
        $reinit();
        echo json_encode(['variant' => $variant], JSON_UNESCAPED_SLASHES), "\n";
        exit(0);
    }
    $writeConfig(XML_PATH_VARIANT, $variant);
    $reinit();
    echo json_encode(['variant' => (string) ($argv[3] ?? '-')], JSON_UNESCAPED_SLASHES), "\n";
    exit(0);
}

if ($cleanup) {
    $menu = $load();
    if ($menu !== null) {
        $menuResource->delete($menu);
    }

    $cmsBlock = $loadBlock();
    if ($cmsBlock !== null) {
        $blockRepository->delete($cmsBlock);
    }

    // Prefer the stash over whatever the caller passed: it is what the store actually had,
    // and it survives a run that died before reporting anything.
    $stashedIdentifier = (string) ($scopeConfig->getValue(XML_PATH_STASH_IDENTIFIER, 'default') ?? '');
    $stashedVariant = (string) ($scopeConfig->getValue(XML_PATH_STASH_VARIANT, 'default') ?? '');

    $writeConfig(XML_PATH_IDENTIFIER, $stashedIdentifier !== '' ? $stashedIdentifier : trim($previous));
    $writeConfig(XML_PATH_VARIANT, $stashedVariant !== '' ? $stashedVariant : trim((string) ($argv[4] ?? '-')));

    $stashedStoreVariant = (string) ($scopeConfig->getValue(XML_PATH_STASH_STORE_VARIANT, 'default') ?? '');
    if ($storeId > 0 && $stashedStoreVariant !== '') {
        if ($stashedStoreVariant === '-') {
            $configWriter->delete(XML_PATH_VARIANT, 'stores', $storeId);
        } else {
            $configWriter->save(XML_PATH_VARIANT, $stashedStoreVariant, 'stores', $storeId);
        }
        $configWriter->delete(XML_PATH_STASH_STORE_VARIANT);
    }

    $configWriter->delete(XML_PATH_STASH_IDENTIFIER);
    $configWriter->delete(XML_PATH_STASH_VARIANT);

    $reinit();
    echo json_encode(['cleaned' => true], JSON_UNESCAPED_SLASHES), "\n";
    exit(0);
}

/**
 * String ids and one level more than an NFT dropdown draws, both deliberate.
 *
 * The ids are the shape the builder actually produces — it reads them from the DOM
 * dataset, so they are strings — and every NFT variant casts them with `(int)`. Left
 * unmapped they all become 0, every node shares one Alpine key, and hovering any parent
 * opens every panel at once. Nothing errors. "Studio Diary" sits at the third level, so a
 * variant that stops short of what the merchant authored is visible too.
 *
 * "Zephyr Atlas" is a `label`: the node type for a heading that only opens a dropdown, and
 * the one type that resolves to an empty URL. Rendered as an anchor it becomes `href=""`,
 * which points at the current page, so the click reloads and assistive technology announces
 * a link that goes nowhere. Every variant did that until 2026-09-05.
 */
// The block the static_block nodes point at. Content, not a title: the measured defect of
// nebula-frontend#157 is a node rendering its TITLE with its content dropped, so the marker
// the suite greps for lives only in the content and the title is a different invented string.
$cmsBlock = $loadBlock() ?? $blockFactory->create();
$cmsBlock->setIdentifier(E2E_BLOCK_IDENTIFIER);
$cmsBlock->setTitle('Zephyr Gazette');
$cmsBlock->setContent('<div class="nft-e2e-menu-block"><p>' . E2E_BLOCK_MARKER . '</p></div>');
$cmsBlock->setIsActive(true);
$cmsBlock->setData('store_id', [\Magento\Store\Model\Store::DEFAULT_STORE_ID]);
$blockRepository->save($cmsBlock);
$blockId = (string) $cmsBlock->getId();

$tree = [
    ['id' => 'e2e-a', 'type' => 'custom_url', 'label' => 'Zephyr Lookbook', 'url' => '/', 'children' => [
        ['id' => 'e2e-a1', 'type' => 'custom_url', 'label' => 'Spring Edit', 'url' => '/'],
        // A static_block CHILD: renders its content in the parent's megamenu column.
        ['id' => 'e2e-a2', 'type' => 'static_block', 'label' => 'Zephyr Gazette Column', 'block_id' => $blockId],
    ]],
    ['id' => 'e2e-b', 'type' => 'custom_url', 'label' => 'Zephyr Journal', 'url' => '/', 'children' => [
        ['id' => 'e2e-b1', 'type' => 'custom_url', 'label' => 'Field Notes', 'url' => '/', 'children' => [
            ['id' => 'e2e-b1a', 'type' => 'custom_url', 'label' => 'Studio Diary', 'url' => '/'],
        ]],
        ['id' => 'e2e-b2', 'type' => 'custom_url', 'label' => 'Atelier Hours', 'url' => '/'],
    ]],
    ['id' => 'e2e-c', 'type' => 'custom_url', 'label' => 'Zephyr Archive', 'url' => 'https://example.test/archive', 'new_window' => true, 'css_class' => 'is-highlighted'],
    ['id' => 'e2e-d', 'type' => 'label', 'label' => 'Zephyr Atlas', 'url' => '', 'children' => [
        ['id' => 'e2e-d1', 'type' => 'custom_url', 'label' => 'Harbour Guide', 'url' => '/'],
    ]],
    // A static_block at the TOP level: opens its own megamenu panel.
    ['id' => 'e2e-e', 'type' => 'static_block', 'label' => 'Zephyr Gazette Panel', 'block_id' => $blockId],
];

$menu = $load() ?? $menuFactory->create();
$menu->setIdentifier(E2E_IDENTIFIER);
$menu->setTitle('NFT e2e menu');
$menu->setIsActive(true);
$menu->setJsonStructure((string) json_encode($tree, JSON_UNESCAPED_SLASHES));
// Store 0: the menu resolves for every store view, so the test needs no store lookup.
$menu->setData('store_id', [\Magento\Store\Model\Store::DEFAULT_STORE_ID]);
$menuResource->save($menu);

/**
 * Remember the store's real settings once, not on every run.
 *
 * Reading the live value each time is the obvious way and it destroys what it is meant to
 * protect: the second seed without a cleanup in between reads `nft_e2e_menu` — its own
 * value — and reports THAT as what to restore, so the store's actual menu is gone with no
 * record of it. Seen here on 2026-08-20, which is why the stash exists. Written only when
 * absent, so an interrupted run leaves the first, true value in place.
 */
$stash = static function (string $path, string $stashPath) use ($scopeConfig, $configWriter): string {
    $stashed = $scopeConfig->getValue($stashPath, 'default');
    if ($stashed !== null && $stashed !== '') {
        return (string) $stashed;
    }

    $live = (string) $scopeConfig->getValue($path, 'default');
    $configWriter->save($stashPath, $live !== '' ? $live : '-');

    return $live !== '' ? $live : '-';
};

$previousIdentifier = $stash(XML_PATH_IDENTIFIER, XML_PATH_STASH_IDENTIFIER);
$previousVariant = $stash(XML_PATH_VARIANT, XML_PATH_STASH_VARIANT);

$configWriter->save(XML_PATH_IDENTIFIER, E2E_IDENTIFIER);
$reinit();

echo json_encode([
    'identifier' => E2E_IDENTIFIER,
    'previousIdentifier' => $previousIdentifier,
    // What the header must show, and what it must not.
    'roots' => ['Zephyr Lookbook', 'Zephyr Journal', 'Zephyr Archive', 'Zephyr Atlas'],
    'children' => ['Field Notes', 'Atelier Hours'],
    'tooDeep' => 'Studio Diary',
    // A heading with no target. Every variant rendered it as href="" until 2026-09-05.
    'labelRoot' => 'Zephyr Atlas',
    // Two settings the builder offers that no NFT variant read until 2026-08-20.
    'newWindowLabel' => 'Zephyr Archive',
    'authoredClass' => 'is-highlighted',
    // The static_block fixture: the marker lives only in the block's CONTENT, so finding it
    // proves the content rendered — the node labels rendering alone is nebula-frontend#157.
    'staticBlockRootLabel' => 'Zephyr Gazette Panel',
    'staticBlockChildLabel' => 'Zephyr Gazette Column',
    'staticBlockMarker' => E2E_BLOCK_MARKER,
    'previousVariant' => $previousVariant,
], JSON_UNESCAPED_SLASHES), "\n";
