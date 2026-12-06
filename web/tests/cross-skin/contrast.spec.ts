import AxeBuilder from "@axe-core/playwright";
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import {
  baseSkins,
  baseUrl,
  magentoRoot,
  restoreSkin,
  salableProductPath,
  setSkin,
  snapshotSkin,
  storeCodeFor,
  storeCodes,
  storeView,
  type SkinSnapshot,
} from "../magento";

/**
 * Rendered colour contrast, for every skin in both colour modes.
 *
 * The skin parity check reads token pairs, and the a11y sweep audits the default skin only and leaves
 * `.category-hero` out. Neither sees what a skin's CSS and seeded content do to a rendered page. This
 * gate runs axe-core's `color-contrast` rule alone over each skin's pages, light and dark, and fails on
 * any AA violation, authored content included.
 *
 * A skin is tested on the store view that already wears its family (`track-christmas` on the store
 * whose own skin is `track` or a `track-*` campaign), so its seeded content is what gets measured.
 * A skin no store view wears is tested on the store under test. Every switch goes through setSkin()
 * and the original skin rows are put back afterwards.
 *
 * Colour mode is the visitor choice the header toggle stores under `nft-color-mode`; the theme's
 * no-flash head setter turns it into `.dark` on `<html>` before paint, for every skin alike.
 *
 * The skins are every base skin the install registers, so a newly installed skin package is measured
 * without an edit here. `NFT_CONTRAST_SKINS` and `NFT_CONTRAST_CAMPAIGNS` (`skin:cms-page,…`, empty for none) narrow the
 * matrix for a shop that does not carry every demo. `NFT_CONTRAST_CATEGORY` names the category path for a
 * shop whose home page links to none. A skin or page named here that the shop cannot
 * render fails, rather than passing on a page that was never measured.
 */

const root = magentoRoot();

/**
 * A comma list from the environment, or the fallback when the variable is unset.
 *
 * @param value The raw variable.
 * @param fallback The list to use when unset.
 * @returns The trimmed, non-empty items.
 */
function list(value: string | undefined, fallback: string): string[] {
  return (value ?? fallback)
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

const SKINS = process.env.NFT_CONTRAST_SKINS !== undefined ? list(process.env.NFT_CONTRAST_SKINS, "") : root ? baseSkins(root) : [];

/** Campaign skins with the CMS page the campaign renders as its home page. */
const CAMPAIGNS = list(
  process.env.NFT_CONTRAST_CAMPAIGNS,
  "track-black-friday:track-home-black-friday,track-christmas:track-home-christmas",
).map((pair) => {
  const [skin, page] = pair.split(":");
  return { skin, page };
});

const MODES = ["light", "dark"] as const;
type Mode = (typeof MODES)[number];

type PageKind = "home" | "category" | "product" | "cart" | "login" | "campaign home";

type Target = { skin: string; pages: Array<{ name: PageKind; path?: string }> };

const STANDARD: Target["pages"] = [
  { name: "home", path: "/" },
  { name: "category" },
  { name: "product" },
  { name: "cart", path: "/checkout/cart/" },
  { name: "login", path: "/customer/account/login/" },
];

const TARGETS: Target[] = [
  ...SKINS.map((skin) => ({ skin, pages: STANDARD })),
  ...CAMPAIGNS.map(({ skin, page }) => ({ skin, pages: [{ name: "campaign home" as const, path: `/${page}` }] })),
];

type AxeNode = {
  target: unknown[];
  any: Array<{ data?: { fgColor?: string; bgColor?: string; contrastRatio?: number; expectedContrastRatio?: string } | null }>;
};

/**
 * One line per failing element: where it is, its colours and its ratio against the AA floor.
 *
 * @param nodes The nodes of axe's color-contrast violation.
 * @returns The lines, joined.
 */
function describe(nodes: AxeNode[]): string {
  return nodes
    .map((node) => {
      const data = node.any[0]?.data ?? {};
      return `  ${JSON.stringify(node.target)} ${data.fgColor} on ${data.bgColor} = ${data.contrastRatio}:1 (needs ${data.expectedContrastRatio})`;
    })
    .join("\n");
}

/**
 * The store view a skin is measured on: the first one whose own skin shares the skin's family,
 * else the store under test.
 *
 * @param skin The skin code.
 * @returns The store view code and the URL it serves on, without a trailing slash.
 */
function storeFor(skin: string): { code: string; url: string } {
  const fallback = { code: storeCodeFor(root!), url: baseUrl() ?? "" };
  const family = skin.split("-")[0];
  for (const code of storeCodes(root!)) {
    const view = storeView(root!, code);
    if (view.url !== "" && view.skin.split("-")[0] === family) return { code, url: view.url };
  }
  return fallback;
}

/**
 * The first category page the store's home page links to.
 *
 * @param request The Playwright request context.
 * @param url The store view's base URL.
 * @param exclude A path that must not be picked, such as the product page.
 * @returns The category path, or null when the home page links to none.
 */
async function categoryPath(request: APIRequestContext, url: string, exclude: string | null): Promise<string | null> {
  const html = await (await request.get(`${url}/`, { ignoreHTTPSErrors: true })).text();
  const host = new URL(url).host;
  for (const match of html.matchAll(/href="([^"#?]+\.html)"/g)) {
    const link = new URL(match[1], `${url}/`);
    if (link.host === host && link.pathname !== exclude) return link.pathname;
  }
  return null;
}

/**
 * Open a page in a colour mode and confirm it rendered that mode and that skin.
 *
 * @param page The Playwright page.
 * @param url The absolute URL.
 * @param mode The colour mode to store before any page script runs.
 * @param skin The skin the page must carry on `<html data-nft-skin>`.
 */
async function open(page: Page, url: string, mode: Mode, skin: string): Promise<void> {
  await page.addInitScript((m) => {
    try {
      localStorage.setItem("nft-color-mode", m);
    } catch {
      /* consent-gated storage still leaves the configured default, which the assertion below catches */
    }
  }, mode);
  const response = await page.goto(url, { waitUntil: "load" });
  expect(response?.status(), `${url} did not render`).toBe(200);
  await page.waitForFunction(() => (window as unknown as { Alpine?: unknown }).Alpine !== undefined);
  await page.evaluate(() => document.fonts.ready);

  const rendered = await page.evaluate(() => ({
    dark: document.documentElement.classList.contains("dark"),
    skin: document.documentElement.dataset.nftSkin ?? "",
  }));
  expect(rendered.skin, `skin ${skin} is not installed or not active on ${url}`).toBe(skin);
  expect(rendered.dark, `the ${mode} pass must render ${mode}`).toBe(mode === "dark");
}

test.describe("rendered contrast", () => {
  test.skip(root === null, "No Magento CLI found. Set MAGENTO_ROOT, or run this from inside the dev install.");

  // Playwright tears a worker down after a failed test and runs this first, so the next worker's
  // snapshot reads the shop's own skins again.
  const snapshots: SkinSnapshot[] = [];
  test.afterAll(() => {
    if (root) for (const snapshot of snapshots.reverse()) restoreSkin(root, snapshot);
  });

  test("every registered skin is in the matrix", () => {
    expect(SKINS.length, "no skin to measure: the install registers none, or NFT_CONTRAST_SKINS is empty").toBeGreaterThan(0);
  });

  for (const target of TARGETS) {
    test(`${target.skin} meets AA contrast in light and dark`, async ({ page, request }) => {
      test.setTimeout(60_000 + target.pages.length * 60_000);
      const store = storeFor(target.skin);
      snapshots.push(snapshotSkin(root!, store.code));
      setSkin(root!, target.skin, store.code);
      const product = salableProductPath(root!, store.code);

      for (const { name, path: fixed } of target.pages) {
        const path =
          fixed ??
          (name === "product"
            ? product && `/${product.replace(/^\//, "")}`
            : (process.env.NFT_CONTRAST_CATEGORY ??
              (await categoryPath(request, store.url, product && `/${product.replace(/^\//, "")}`))));

        for (const mode of MODES) {
          await test.step(`${name} (${mode})`, async () => {
            expect.soft(path, `no ${name} page found on the ${store.code} store view`).toBeTruthy();
            if (!path) return;
            await open(page, `${store.url}${path}`, mode, target.skin);

            const results = await new AxeBuilder({ page }).withRules(["color-contrast"]).analyze();
            const nodes = results.violations.flatMap((v) => v.nodes as unknown as AxeNode[]);
            for (const node of nodes) {
              const data = node.any[0]?.data ?? {};
              console.log(
                `CONTRAST\t${target.skin}\t${name}\t${mode}\t${JSON.stringify(node.target)}\t${data.contrastRatio}\t${data.expectedContrastRatio}\t${data.fgColor}\t${data.bgColor}`,
              );
            }
            expect
              .soft(nodes, `AA contrast failures, ${target.skin} ${name} ${mode} (${store.url}${path}):\n${describe(nodes)}`)
              .toHaveLength(0);
          });
        }
      }
    });
  }
});
