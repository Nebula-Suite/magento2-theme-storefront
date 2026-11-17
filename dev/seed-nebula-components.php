<?php

/**
 * Seed a CMS page containing EVERY registered Nebula component, each with an
 * empty data bag, then print the page's storefront path.
 *
 * A CMS page rather than the category hero: the hero renders only `row` and `banner`
 * (CategoryHero::PALETTE) and silently drops every other node.
 *
 * Why empty data bags: component defaults are applied by the Nebula EDITOR, not by the
 * renderer, so anything not authored through the editor — seeded content, an import, an
 * integration, or an existing node of a component that later gains a field — arrives
 * without them. That is the path a real defect took on 2026-08-12, where `banner` read
 * `$data['variant']` after `??` had guarded only the check, warned invisibly in CLI and
 * 500'd in a request. Rendering every component with nothing set is therefore the state
 * most likely to break, not an artificial one.
 *
 * The CMS session's suite asserts the render endpoint returns 200 for exactly this input.
 * This script exists so the storefront side can ask the other half of the question: does
 * it LOOK like anything, on both skins, in both colour schemes.
 *
 * Usage:  php seed-nebula-components.php <magento-root> [store-code]
 * Output: the storefront path to fetch, on stdout. Any other output is a failure.
 */

declare(strict_types=1);

$root = $argv[1] ?? null;
$storeCode = $argv[2] ?? '';

if ($root === null || !is_file($root . '/app/bootstrap.php')) {
    fwrite(STDERR, "usage: php seed-nebula-components.php <magento-root> [store-code]\n");
    exit(2);
}

require $root . '/app/bootstrap.php';

$bootstrap = \Magento\Framework\App\Bootstrap::create($root, $_SERVER);
$om = $bootstrap->getObjectManager();
$om->get(\Magento\Framework\App\State::class)->setAreaCode('frontend');

// Nebula is optional. Without it there is nothing to seed and the caller should skip.
foreach (
    [
    \Nebula\Component\Model\Component\Registry::class,
    \Nebula\Cms\Model\Content\Serializer::class,
    \Nebula\Cms\Model\Surface\CmsPageAdapter::class,
    ] as $required
) {
    if (!class_exists($required)) {
        fwrite(STDERR, "Nebula is not installed ({$required} missing)\n");
        exit(3);
    }
}

$storeManager = $om->get(\Magento\Store\Model\StoreManagerInterface::class);
$storeId = (int) ($storeCode !== '' ? $storeManager->getStore($storeCode) : $storeManager->getDefaultStoreView())?->getId();

$registry = $om->get(\Nebula\Component\Model\Component\Registry::class);
$types = array_keys($registry->getDefinitions());
sort($types);

// A container is seeded with one child, so containers are not measured empty-of-children
// (a legitimately empty container renders nothing and would look like a missing component).
$filler = ['type' => 'text', 'data' => ['text' => '<p>x</p>'], 'children' => []];

$tree = [];
foreach ($types as $type) {
    $definition = $registry->getDefinition($type);
    $isContainer = $definition !== null && method_exists($definition, 'isContainer')
        ? (bool) $definition->isContainer()
        : false;

    $tree[] = [
        'type' => $type,
        'data' => [],
        'children' => $isContainer ? [$filler, $filler] : [],
    ];
}

/*
 * THE VARIANT MATRIX — added 2026-08-14, and it is the half this seed was missing.
 *
 * Every node above carries an EMPTY data bag, deliberately, to exercise the no-defaults path.
 * The cost of that, unnoticed until a merchant reported it, is that no OPTION-VALUED field is
 * ever exercised: a banner seeded with `data: []` has no variant, no minimum height and no
 * alignment, so the classes those settings emit — `nebula-banner-h-sm|md|lg`,
 * `nebula-banner--split`, and their equivalents on every other component — are never rendered,
 * never compared across skins, and never seen by this guard at all.
 *
 * That is exactly the shape of the report that prompted this: "the banner has three size
 * settings and switching skins shows no difference". The guard could not have caught it, because
 * the guard had never drawn a banner with a size set.
 *
 * ONE FIELD VARIED AT A TIME, not the cross product. A class is emitted by a single field's
 * value, so sum-of-options covers every class while product-of-options would seed thousands of
 * nodes to cover the same set. If a defect ever needs two settings at once, it earns its own
 * explicit node below rather than an exponential default.
 *
 * Derived from the registry rather than listed here, so a component that gains a select next
 * month is covered the day it lands instead of when somebody remembers this file.
 */
$optionValues = static function (array $field): array {
    $options = $field['options'] ?? [];
    if (is_array($options) && $options !== []) {
        return array_values(array_filter(array_map(
            static fn ($o): string => is_array($o) ? (string) ($o['value'] ?? '') : (string) $o,
            $options
        ), static fn (string $v): bool => $v !== ''));
    }

    // A toggle has no options and two meaningful states.
    return ($field['type'] ?? '') === 'toggle' ? ['1', '0'] : [];
};

$matrix = 0;
foreach ($types as $type) {
    $definition = $registry->getDefinition($type);
    if ($definition === null || !method_exists($definition, 'getFields')) {
        continue;
    }

    $isContainer = method_exists($definition, 'isContainer') && $definition->isContainer();

    foreach ($definition->getFields() as $group) {
        foreach (($group ?? []) as $key => $field) {
            if (!is_array($field)) {
                continue;
            }
            foreach ($optionValues($field) as $value) {
                $tree[] = [
                    'type' => $type,
                    'data' => [$key => $value],
                    'children' => $isContainer ? [$filler] : [],
                ];
                $matrix++;
            }
        }
    }
}

fwrite(STDERR, "variant matrix: {$matrix} node(s) across " . count($types) . " component(s)\n");

// Components that render nothing without content are also seeded WITH content, so the
// guard measures a populated instance rather than an empty shell. The empty-bag copies
// above stay: those exercise the no-defaults path that produced a real 500. The keys are
// the ones the templates actually read.
$tree[] = [
    'type' => 'image',
    'data' => [
        'image' => 'logo/default/nft-test-logo.png',
        'alt_text' => 'seeded image component',
        'aspect' => 'aspect-video',
    ],
    'children' => [],
];
/*
 * THE COMPONENTS THAT NEED REAL DATA — added 2026-08-18, and the last half WS10 was missing.
 *
 * Everything above renders from the node alone. Eight components do not: they render a
 * dashed "pick something" placeholder until they are pointed at content that exists in the
 * store, and a placeholder is a different box, with different classes, from the thing it
 * stands in for. Measuring the placeholder and calling the component covered is how
 * `.nebula-slider-track > *` shipped with no width — the guard had never drawn a slide.
 *
 * Every lookup below is defensive. A store with no CMS blocks, or no category with
 * products, seeds fewer nodes rather than failing: this script runs against whatever
 * install is at hand, and a missing fixture is not a test failure.
 */
$connection = $om->get(\Magento\Framework\App\ResourceConnection::class);
$db = $connection->getConnection();
$table = static fn (string $name): string => $connection->getTableName($name);

/** The category with the most products, so the product slider has something to slide. */
$productCategoryId = (int) $db->fetchOne(
    'SELECT p.category_id FROM ' . $table('catalog_category_product') . ' p'
    . ' GROUP BY p.category_id ORDER BY COUNT(*) DESC LIMIT 1'
);

/** A non-root parent with children, for the category slider and its grid layout. */
$parentCategoryId = (int) $db->fetchOne(
    'SELECT parent_id FROM ' . $table('catalog_category_entity')
    . ' WHERE parent_id > 2 GROUP BY parent_id ORDER BY COUNT(*) DESC LIMIT 1'
);

/** An active CMS block, for the cms_block component and for a static-block widget. */
$cmsBlock = $db->fetchRow(
    'SELECT block_id, identifier FROM ' . $table('cms_block') . ' WHERE is_active = 1'
    . ' ORDER BY block_id LIMIT 1'
) ?: [];

/*
 * A real video, and the reason this is no longer skipped.
 *
 * It was skipped because a populated video embedded a third-party iframe, and that iframe
 * emitted a console error of its own — "Permissions policy violation: compute-pressure is
 * not allowed in this document". The parity suite asserts `snap.errors` is empty on every
 * page it captures, so ONE foreign console error failed it. That reasoning was right about
 * the iframe and wrong about the component: `video.phtml` only builds an iframe for a
 * YouTube or Vimeo URL. Anything else is a direct source in a plain `<video>`, which is
 * same-origin, loads nothing third-party, and says nothing to the console.
 *
 * So the file is written here rather than depended on: a 1546-byte, one-frame H.264 clip,
 * inline as base64 so this script needs no ffmpeg and no fixture directory. A URL to a file
 * that does not exist would be worse than no video at all — a 404 on a media element is a
 * console error, which is the failure this paragraph exists to avoid.
 */
$videoPath = 'nebula-test/tiny.mp4';
$videoFile = $root . '/pub/media/' . $videoPath;
if (!is_file($videoFile)) {
    @mkdir(dirname($videoFile), 0775, true);
    file_put_contents($videoFile, base64_decode(
        'AAAAIGZ0eXBpc29tAAACAGlzb21pc28yYXZjMW1wNDEAAAMVbW9vdgAAAGxtdmhkAAAAAAAAAAAAAAAAAAAD6AAAA+gAAQAAAQAA'
        . 'AAAAAAAAAAAAAAEAAAAAAAAAAAAAAAAAAAABAAAAAAAAAAAAAAAAAABAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAgAA'
        . 'Aj90cmFrAAAAXHRraGQAAAADAAAAAAAAAAAAAAABAAAAAAAAA+gAAAAAAAAAAAAAAAAAAAAAAAEAAAAAAAAAAAAAAAAAAAABAAAA'
        . 'AAAAAAAAAAAAAABAAAAAABAAAAAQAAAAAAAkZWR0cwAAABxlbHN0AAAAAAAAAAEAAAPoAAAAAAABAAAAAAG3bWRpYQAAACBtZGhk'
        . 'AAAAAAAAAAAAAAAAAABAAAAAQABVxAAAAAAALWhkbHIAAAAAAAAAAHZpZGUAAAAAAAAAAAAAAABWaWRlb0hhbmRsZXIAAAABYm1p'
        . 'bmYAAAAUdm1oZAAAAAEAAAAAAAAAAAAAACRkaW5mAAAAHGRyZWYAAAAAAAAAAQAAAAx1cmwgAAAAAQAAASJzdGJsAAAAvnN0c2QA'
        . 'AAAAAAAAAQAAAK5hdmMxAAAAAAAAAAEAAAAAAAAAAAAAAAAAAAAAABAAEABIAAAASAAAAAAAAAABFUxhdmM2Mi4yOC4xMDIgbGli'
        . 'eDI2NAAAAAAAAAAAAAAAGP//AAAANGF2Y0MBZAAK/+EAF2dkAAqs2V7ARAAAAwAEAAADAAg8SJZYAQAGaOvjyyLA/fj4AAAAABBw'
        . 'YXNwAAAAAQAAAAEAAAAUYnRydAAAAAAAABYoAAAAAAAAABhzdHRzAAAAAAAAAAEAAAABAABAAAAAABxzdHNjAAAAAAAAAAEAAAAB'
        . 'AAAAAQAAAAEAAAAUc3RzegAAAAAAAALFAAAAAQAAABRzdGNvAAAAAAAAAAEAAANFAAAAYnVkdGEAAABabWV0YQAAAAAAAAAhaGRs'
        . 'cgAAAAAAAAAAbWRpcmFwcGwAAAAAAAAAAAAAAAAtaWxzdAAAACWpdG9vAAAAHWRhdGEAAAABAAAAAExhdmY2Mi4xMi4xMDIAAAAI'
        . 'ZnJlZQAAAs1tZGF0AAACrQYF//+p3EXpvebZSLeWLNgg2SPu73gyNjQgLSBjb3JlIDE2NSByMzIyMiBiMzU2MDVhIC0gSC4yNjQv'
        . 'TVBFRy00IEFWQyBjb2RlYyAtIENvcHlsZWZ0IDIwMDMtMjAyNSAtIGh0dHA6Ly93d3cudmlkZW9sYW4ub3JnL3gyNjQuaHRtbCAt'
        . 'IG9wdGlvbnM6IGNhYmFjPTEgcmVmPTMgZGVibG9jaz0xOjA6MCBhbmFseXNlPTB4MzoweDExMyBtZT1oZXggc3VibWU9NyBwc3k9'
        . 'MSBwc3lfcmQ9MS4wMDowLjAwIG1peGVkX3JlZj0xIG1lX3JhbmdlPTE2IGNocm9tYV9tZT0xIHRyZWxsaXM9MSA4eDhkY3Q9MSBj'
        . 'cW09MCBkZWFkem9uZT0yMSwxMSBmYXN0X3Bza2lwPTEgY2hyb21hX3FwX29mZnNldD0tMiB0aHJlYWRzPTEgbG9va2FoZWFkX3Ro'
        . 'cmVhZHM9MSBzbGljZWRfdGhyZWFkcz0wIG5yPTAgZGVjaW1hdGU9MSBpbnRlcmxhY2VkPTAgYmx1cmF5X2NvbXBhdD0wIGNvbnN0'
        . 'cmFpbmVkX2ludHJhPTAgYmZyYW1lcz0zIGJfcHlyYW1pZD0yIGJfYWRhcHQ9MSBiX2JpYXM9MCBkaXJlY3Q9MSB3ZWlnaHRiPTEg'
        . 'b3Blbl9nb3A9MCB3ZWlnaHRwPTIga2V5aW50PTI1MCBrZXlpbnRfbWluPTEgc2NlbmVjdXQ9NDAgaW50cmFfcmVmcmVzaD0wIHJj'
        . 'X2xvb2thaGVhZD00MCByYz1jcmYgbWJ0cmVlPTEgY3JmPTIzLjAgcWNvbXA9MC42MCBxcG1pbj0wIHFwbWF4PTY5IHFwc3RlcD00'
        . 'IGlwX3JhdGlvPTEuNDAgYXE9MToxLjAwAIAAAAAQZYiEABX//vfJ78Cm69vfgQ=='
    ));
}
$mediaUrl = $om->get(\Magento\Store\Model\StoreManagerInterface::class)
    ->getStore($storeId)
    ->getBaseUrl(\Magento\Framework\UrlInterface::URL_TYPE_MEDIA);

// `tile` puts its image straight into src, unlike `image`, which resolves a media-relative
// path through the media URL. A bare 'logo/default/…' therefore resolves against the PAGE
// url and 404s — which the parity suite reads as a console error on whatever page it happens
// to attribute it to.
$slide = static fn (string $title, string $text): array => [
    'type' => 'tile',
    'data' => [
        'image' => rtrim($mediaUrl, '/') . '/logo/default/nft-test-logo.png',
        'title' => $title,
        'text' => '<p>' . $text . '</p>',
        'link_url' => '#',
        'link_text' => 'Read more',
    ],
    'children' => [],
];

/*
 * The registry keys these by the definition's `name`, which is HYPHENATED — `product-carousel`,
 * not the `product_carousel.json` filename. A node whose type matches no definition renders as
 * nothing at all, with no warning anywhere. Everything above derives its type from the registry
 * and cannot get this wrong; these are the only hand-written types in this file, so they are
 * checked against the registry below and a renamed component fails the seed.
 */
$populated = [
    // Children are what a slider IS. Seeded empty it renders an empty track, which has the
    // marker class and none of the layout the slides depend on.
    ['type' => 'slider', 'data' => ['title' => 'Seeded slider'], 'children' => [
        $slide('First slide', 'One'),
        $slide('Second slide', 'Two'),
        $slide('Third slide', 'Three'),
    ]],
];

if ($productCategoryId > 0) {
    $populated[] = ['type' => 'product-carousel', 'data' => [
        'title' => 'Seeded product carousel',
        'category_id' => (string) $productCategoryId,
        'page_size' => '4',
        'layout' => 'slider',
        // The action buttons are markup nothing else on the page emits: a submit button, an
        // icon button, and their hover states.
        'show_rating' => '1',
        'show_price' => '1',
        'show_add_to_cart' => '1',
        'show_wishlist' => '1',
        'show_compare' => '1',
    ], 'children' => []];
}

if ($parentCategoryId > 0) {
    // Both layouts: the slider track and the grid are different elements with different
    // classes, and only one of them can be measured per node.
    $populated[] = ['type' => 'category-carousel', 'data' => [
        'title' => 'Seeded category slider',
        'parent_category' => (string) $parentCategoryId,
        'layout' => 'slider',
        'max_items' => '6',
    ], 'children' => []];
    $populated[] = ['type' => 'category-carousel', 'data' => [
        'title' => 'Seeded category grid',
        'parent_category' => (string) $parentCategoryId,
        'layout' => 'grid',
        'columns' => 'md:grid-cols-3',
        'max_items' => '6',
    ], 'children' => []];
}

if (isset($cmsBlock['identifier'])) {
    $populated[] = ['type' => 'block', 'data' => [
        'identifier' => (string) $cmsBlock['identifier'],
    ], 'children' => []];
    // The widget goes through the CMS page filter, so a static-block widget exercises the
    // whole directive pipeline without depending on a widget instance existing.
    $populated[] = ['type' => 'widget', 'data' => [
        'widget' => '{{widget type="Magento\\Cms\\Block\\Widget\\Block"'
            . ' template="widget/static_block/default.phtml"'
            . ' block_id="' . (int) $cmsBlock['block_id'] . '"}}',
    ], 'children' => []];
}

// `{{config path=…}}` rather than `{{customVar code=…}}`: it resolves against store config,
// which every install has, so this needs no fixture and cannot resolve to empty.
$populated[] = ['type' => 'variable', 'data' => [
    'variable' => '{{config path="general/store_information/name"}}',
    'tag' => 'span',
], 'children' => []];

$populated[] = ['type' => 'video', 'data' => [
    'video_url' => rtrim($mediaUrl, '/') . '/' . $videoPath,
    'aspect' => 'aspect-video',
    'max_width' => 'max-w-2xl',
], 'children' => []];

$unknown = array_diff(array_unique(array_column($populated, 'type')), $types);
if ($unknown !== []) {
    fwrite(STDERR, 'not registered: ' . implode(', ', $unknown) . "\n");
    exit(5);
}

$tree = array_merge($tree, $populated);
fwrite(STDERR, sprintf(
    "populated: %d node(s) (products from category %d, children of %d, cms block %s)\n",
    count($populated),
    $productCategoryId,
    $parentCategoryId,
    $cmsBlock['identifier'] ?? '(none)'
));

// No `nebula-` in the identifier: Magento puts it in a body class, and the suites scope
// their walks to `[class*="nebula-"]`, which would then match the whole page.
$identifier = 'component-fixture';
$pageRepository = $om->get(\Magento\Cms\Api\PageRepositoryInterface::class);
$pageId = (int) $om->get(\Magento\Cms\Model\ResourceModel\Page::class)->checkIdentifier($identifier, $storeId);
if ($pageId === 0) {
    $page = $om->get(\Magento\Cms\Api\Data\PageInterfaceFactory::class)->create()
        ->setIdentifier($identifier)
        ->setTitle('Nebula component fixture')
        ->setPageLayout('1column')
        ->setIsActive(true)
        ->setStoreId([0]);
    $pageId = (int) $pageRepository->save($page)->getId();
}

$serializer = $om->get(\Nebula\Cms\Model\Content\Serializer::class);
$om->get(\Nebula\Cms\Model\Surface\CmsPageAdapter::class)
    ->saveContent($pageId, 0, $serializer->encode($tree));

fwrite(STDERR, sprintf("seeded %d node(s) on CMS page %d\n", count($tree), $pageId));
echo '/' . $identifier;
