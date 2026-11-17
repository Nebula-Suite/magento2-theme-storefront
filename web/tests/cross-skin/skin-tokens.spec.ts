import { test, expect, type Page } from "@playwright/test";
import { findPdp, magentoRoot, restoreSkin, setSkin, snapshotSkin, storeConfig, type SkinSnapshot } from "../magento";

/**
 * A skin is a token set: switching to one changes the tokens, and the components that read them
 * follow, with the stylesheet untouched.
 *
 * Store-gated: the skin is store configuration baked into the full-page cache, so the suite
 * switches it via `bin/magento` and flushes. Without a Magento CLI it skips rather than fails.
 */

const root = magentoRoot();

let original: SkinSnapshot = [];
const PRIMARY_BUTTON = 'button.btn[class~="--primary"]';

/**
 * Midnight's primary and control radius as the browser computes them in the light scheme. Compared
 * resolved, never as the declared string, so a `light-dark()` token reads the same as a plain hex.
 */
const MIDNIGHT = {
  primary: "rgb(79, 70, 229)",
  buttonRadius: "8px",
};

/**
 * An admin primary color is declared after the skin's tokens and wins over them, so on a store
 * that sets one the page shows that color whatever the skin.
 */
const configuredPrimary = root ? storeConfig(root, "nebula_nft/appearance/primary_color") : "";

type Reading = {
  primary: string;
  expectedPrimary: string;
  buttonBackground: string;
  buttonRadius: string;
};

/**
 * Load a product page and read the resolved primary token and the primary button that consumes it.
 *
 * @param page The Playwright page.
 * @returns The resolved primary, the admin color resolved the same way (empty when unset), and the
 *   button's computed styles.
 */
async function read(page: Page): Promise<Reading> {
  const pdp = await findPdp(page.request);
  expect(pdp, "no product page with an add-to-cart form on the home page; set NFT_PDP").not.toBeNull();
  await page.goto(pdp!, { waitUntil: "networkidle" });
  const button = page.locator(PRIMARY_BUTTON).first();
  await expect(button, `no primary button on ${pdp}`).toBeVisible();

  return button.evaluate((el, configured) => {
    const resolve = (value: string): string => {
      const probe = document.createElement("div");
      probe.style.backgroundColor = value;
      document.body.append(probe);
      const color = getComputedStyle(probe).backgroundColor;
      probe.remove();
      return color;
    };

    const cs = getComputedStyle(el);
    return {
      primary: resolve("var(--color-primary)"),
      expectedPrimary: configured ? resolve(configured) : "",
      buttonBackground: cs.backgroundColor,
      buttonRadius: cs.borderTopLeftRadius,
    };
  }, configuredPrimary);
}

test.describe("skin tokens", () => {
  test.skip(
    root === null,
    "No Magento CLI found — set MAGENTO_ROOT, or run this from inside the dev install.",
  );

  test.describe.configure({ mode: "serial" });
  test.use({ colorScheme: "light" });

  test("switching to midnight changes the primary token and the button that reads it", async ({
    page,
  }) => {
    original = snapshotSkin(root!);
    setSkin(root!, "default");
    const before = await read(page);

    setSkin(root!, "midnight");
    const after = await read(page);

    expect(after.primary).toBe(after.expectedPrimary || MIDNIGHT.primary);
    expect(after.buttonBackground).toBe(after.primary);
    expect(after.buttonRadius).toBe(MIDNIGHT.buttonRadius);

    // A default that already matched midnight would make the assertions above vacuous.
    expect(before.buttonRadius).not.toBe(MIDNIGHT.buttonRadius);
    if (!configuredPrimary) {
      expect(before.primary).not.toBe(MIDNIGHT.primary);
    }
  });

  test.afterAll(() => {
    if (root && original.length) restoreSkin(root, original);
  });
});
