import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { test, expect, type Page } from '@playwright/test';

import { cleanRenderCaches, magentoRoot, storeCodeFor } from '../magento';

/**
 * A menu built in the Nebula admin renders in the NFT header.
 *
 * The browser half of WS9 F4. The seam is a plugin on NftCore's Navigation view model, so
 * the Nebula tree flows through whichever menu variant the merchant chose and no template
 * was ported — which means what can break is not markup but SHAPE, and every way it breaks
 * is silent:
 *
 * - **Identity.** The obvious seed is `nebula-menu:populate:categories`, and it would make
 *   this suite worthless: NFT's own navigation IS the category tree, so that menu renders
 *   identically whether the seam works or does nothing at all. The fixture invents labels
 *   no category and no CMS page carries, and the test asserts the category labels are GONE
 *   as well as the Nebula ones present.
 * - **Alpine keys.** Nebula node ids are strings; every variant casts them with `(int)`.
 *   Unmapped they all become 0, so one hover opens every panel. Nothing errors — only
 *   counting distinct keys catches it, and only with more than one parent to compare.
 * - **Depth.** A level authored below what the variant asks for is invisible, not broken.
 *   Every variant asks for three; a template that forgets to say so silently loses one.
 * - **No target.** A `label` node has no URL by design. As an anchor it becomes `href=\"\"`,
 *   which resolves to the current page, so the heading looks and behaves like a link that
 *   reloads. The page is valid HTML and the label reads correctly, so only asking for the
 *   element finds it.
 *
 * Store-gated like the Nebula cross-skin suite: it seeds through Magento, so without a
 * store, a CLI, or the Menu Manager installed it skips rather than fails.
 *
 * It lives beside the cross-skin suites rather than in `tests/e2e` for the reason they do:
 * it CHANGES STORE-WIDE CONFIGURATION — the active menu and the menu variant — so it cannot
 * share a store with anything reading pages in parallel. Under the fast suite's
 * `fullyParallel` it failed intermittently, reporting the category tree because a smoke
 * worker had loaded `/` across the seed. This config is `workers: 1`.
 */

type Fixture = {
  identifier: string;
  previousIdentifier: string;
  previousVariant: string;
  newWindowLabel: string;
  authoredClass: string;
  roots: string[];
  children: string[];
  tooDeep: string;
  labelRoot: string;
  staticBlockRootLabel: string;
  staticBlockChildLabel: string;
  staticBlockMarker: string;
};

/** Labels NFT's own navigation shows. Their absence is what proves the swap happened. */
const CATEGORY_LABELS = ['Women', 'Men', 'Gear', 'Training'] as const;

const root = magentoRoot();
const storeCode = root === null ? '' : storeCodeFor(root).replace(/^default$/, '');
const seedScript = fileURLToPath(new URL('../../../dev/seed-nebula-menu.php', import.meta.url));

function php(args: string[]): string {
  return execFileSync('php', [seedScript, root!, ...args], {
    encoding: 'utf8',
    env: { ...process.env, NFT_E2E_STORE: storeCode },
  }).trim();
}

function flush(): void {
  cleanRenderCaches(root!);
}

/**
 * The text the header RENDERS, visible or not.
 *
 * `textContent`, not `innerText`, and the difference is the whole assertion. Dropdown
 * children are server-rendered inside `x-show`/`x-cloak` panels, so they are in the DOM
 * and invisible until hover — `innerText` returns only the top level and the suite fails
 * claiming the children never rendered. What these tests ask is whether a level was
 * EMITTED; whether it is on screen before you hover is a different question, and one the
 * variant owns rather than the seam.
 *
 * Scoped to `header` rather than the page because the fixture's links point at `/`, and
 * the home page's own content would otherwise be searched for the same words.
 */
async function headerText(page: Page): Promise<string> {
  return ((await page.locator('header').first().textContent()) ?? '').replace(/\s+/g, ' ');
}

/**
 * The text the DESKTOP nav renders, visible or not.
 *
 * Narrower than `headerText` on purpose. The mobile accordion emits every level for every
 * variant, so a header-wide assertion about depth passes on a desktop panel that dropped
 * the level entirely — the mobile markup answers for it. Depth has to be asked of the
 * panel that is supposed to draw it.
 */
async function navText(page: Page): Promise<string> {
  return ((await page.locator('header nav').first().textContent()) ?? '').replace(/\s+/g, ' ');
}

/** Every Alpine menu key the header emits, per parent node. */
async function menuKeys(page: Page): Promise<number[]> {
  return page.evaluate(() => {
    const html = document.querySelector('header')?.innerHTML ?? '';
    return [...html.matchAll(/(?:isOpen|toggleExpand)\((\d+)\)/g)].map((m) => Number(m[1]));
  });
}

test.describe('nebula menu in the NFT header', () => {
  test.skip(
    root === null,
    'No Magento CLI found — set MAGENTO_ROOT, or run this from inside the dev install.',
  );

  test.describe.configure({ mode: 'serial' });

  let fixture: Fixture | null = null;

  test.beforeAll(() => {
    if (root === null) return;
    // A missing script is a broken test, not an absent module. Skipping on it is how a
    // suite reports green about something it never ran — the failure mode this repo
    // already met once, with a wrong store URL.
    if (!existsSync(seedScript)) {
      throw new Error(`seed script not found at ${seedScript}`);
    }
    try {
      fixture = JSON.parse(php([]));
    } catch {
      fixture = null; // Menu Manager absent — every test skips.
    }
    if (fixture !== null) flush();
  });

  test.afterAll(() => {
    if (root === null || fixture === null) return;
    // The script restores the identifier AND the variant from its own stash, so an
    // interrupted run still leaves the store as it found it.
    try {
      php(['--cleanup']);
      flush();
    } catch {
      // A failed teardown must not turn a green run red; the stash survives for next time.
    }
  });

  test('the Nebula menu replaces the category tree', async ({ page }) => {
    test.skip(fixture === null, 'Nebula Menu Manager is not installed in this environment.');

    await page.goto('/', { waitUntil: 'domcontentloaded' });
    const text = await headerText(page);

    for (const label of [...fixture!.roots, ...fixture!.children]) {
      expect(text, `header should show the Nebula item "${label}"`).toContain(label);
    }
    // The half that fails on an unpatched theme: NFT's own tree must be gone, not merely
    // joined by the Nebula one.
    for (const label of CATEGORY_LABELS) {
      expect(text, `category label "${label}" should be gone once a Nebula menu is configured`)
        .not.toContain(label);
    }
  });

  test('each parent gets its own Alpine key', async ({ page }) => {
    test.skip(fixture === null, 'Nebula Menu Manager is not installed in this environment.');

    await page.goto('/', { waitUntil: 'domcontentloaded' });
    const keys = await menuKeys(page);

    expect(keys.length, 'the fixture has parents, so there must be keys to check').toBeGreaterThan(0);
    expect(keys, 'a key of 0 is a string id cast rather than mapped').not.toContain(0);
    // The fixture has two parents at the top level precisely so this can be asserted: with
    // one parent, collided keys and correct keys look identical.
    expect(new Set(keys).size, 'both parents must be independently openable').toBeGreaterThanOrEqual(2);
  });

  // Every variant draws three levels. Until 2026-09-05 only `megamenu` asked the seam for
  // more than one level of children, so the other three truncated an authored third level
  // in the only way that leaves no trace: the markup was never emitted, the page returned
  // 200, and a merchant looking at a menu they had built three deep saw two. Asserted per
  // variant rather than once, because the depth is requested in each template — one
  // variant left on the default is exactly the regression this catches.
  for (const variant of ['inline', 'left', 'megamenu', 'shop'] as const) {
    test(`the ${variant} variant emits all three authored levels`, async ({ page }) => {
      test.skip(fixture === null, 'Nebula Menu Manager is not installed in this environment.');

      php(['--variant', variant]);
      flush();

      await page.goto('/', { waitUntil: 'domcontentloaded' });

      for (const scope of [headerText, navText]) {
        const text = await scope(page);
        expect(text, 'the second level should render').toContain(fixture!.children[0]);
        expect(text, `the third level ("${fixture!.tooDeep}") should render`)
          .toContain(fixture!.tooDeep);
      }
      // Cheap to assert here and true of every variant: the fixture's `label` node has no
      // URL, and an empty href is a link to the current page rather than no link at all.
      await expect(
        page.locator('header a[href=""]'),
        'a node with no target must not render as an anchor',
      ).toHaveCount(0);

      // The static_block fixture, per variant. The megamenu is the one variant that draws
      // the block's CONTENT (nebula-pro#27); the compact variants render the node as its
      // bare title — today's decided behaviour, asserted so a change to it is a choice
      // rather than an accident (see nebula-frontend#157 for the open product question).
      const header = await headerText(page);
      if (variant === 'megamenu') {
        for (const scope of [headerText, navText]) {
          expect(await scope(page), 'the block content should render in the megamenu')
            .toContain(fixture!.staticBlockMarker);
        }
      } else {
        expect(header, `the ${variant} variant draws no static-block content`)
          .not.toContain(fixture!.staticBlockMarker);
        expect(header, 'the node itself still renders as its title')
          .toContain(fixture!.staticBlockRootLabel);
      }
    });
  }

  test('a static-block node opens a panel carrying its content in the megamenu', async ({ page }) => {
    test.skip(fixture === null, 'Nebula Menu Manager is not installed in this environment.');

    php(['--variant', 'megamenu']);
    flush();
    await page.goto('/', { waitUntil: 'domcontentloaded' });

    // The top-level node must be an openable trigger, not the inert span #157 measured.
    // Asserted on the element for the same reason the label-node test is: "renders its
    // content somewhere in the DOM" and "a keyboard can open the panel" fail independently.
    const tag = await page.evaluate((label: string) => {
      const li = [...document.querySelectorAll('header nav li')]
        .find((node) => node.textContent?.includes(label));
      return li?.firstElementChild?.tagName ?? null;
    }, fixture!.staticBlockRootLabel);
    expect(tag).toBe('BUTTON');

    // The child static_block fills its column in the parent's panel.
    const nav = await navText(page);
    expect(nav, 'the child static-block content should be emitted inside the parent panel')
      .toContain(fixture!.staticBlockMarker);
  });

  test('a top-level heading with no target is focusable without being a link', async ({ page }) => {
    test.skip(fixture === null, 'Nebula Menu Manager is not installed in this environment.');

    php(['--variant', 'inline']);
    flush();
    await page.goto('/', { waitUntil: 'domcontentloaded' });

    // The dropdown opens on `@focusin`, so a URL-less parent still has to take focus. A
    // <span> cannot, and an anchor would have to lie about where it goes to; a <button>
    // does neither. Asserted on the element rather than the absence of an href, because
    // "not an anchor" and "reachable by keyboard" fail independently.
    const tag = await page.evaluate((label: string) => {
      const li = [...document.querySelectorAll('header nav li')]
        .find((node) => node.textContent?.includes(label));
      return li?.firstElementChild?.tagName ?? null;
    }, fixture!.labelRoot);

    expect(tag).toBe('BUTTON');
  });

  test('what the merchant authored on an item survives to the markup', async ({ page }) => {
    test.skip(fixture === null, 'Nebula Menu Manager is not installed in this environment.');

    php(['--variant', 'inline']);
    flush();
    await page.goto('/', { waitUntil: 'domcontentloaded' });

    // Both settings are mapped by the seam and were dropped by every variant: a merchant
    // ticking "open in new window" got a same-tab link, and no error to explain it.
    const link = page.locator(`header a.${fixture!.authoredClass}`).first();
    await expect(link, 'the authored class should reach the anchor').toHaveCount(1);
    await expect(link).toHaveAttribute('target', '_blank');
    // rel travels with target, or the opened page gets a handle on this one.
    await expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    await expect(link).toContainText(fixture!.newWindowLabel);
  });
});
