import { test, expect, type Locator, type Page } from "@playwright/test";
import { findPdp, magentoRoot, restoreSkin, setSkin, snapshotSkin, type SkinSnapshot } from "../magento";

/**
 * The per-line cart controls (qty, update or edit, remove) sit on one row in the mini cart and on
 * the cart page, as icon buttons with a name, a focus ring and a target of at least 24px.
 *
 * Store-gated like the other cross-skin suites: each skin is switched via `bin/magento` and the
 * cache flushed, and a run with no Magento CLI skips. Every test starts from an empty cart in a
 * fresh browser context and writes one line to it.
 */

const root = magentoRoot();

let original: SkinSnapshot = [];
const SKINS = ["default", "midnight"];
const VIEWPORTS = [
  { width: 390, height: 844 },
  { width: 1440, height: 900 },
];
const MIN_TARGET = 24;

const escapeRegExp = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

let product: { path: string; name: string } | undefined;

/**
 * The shop's own product page and the name it shows, found on the storefront rather than assumed.
 *
 * @param page The Playwright page.
 * @returns The product page path and its heading.
 */
async function shopProduct(page: Page): Promise<{ path: string; name: string }> {
  if (product) return product;
  const path = await findPdp(page.request);
  expect(path, "no product page with an add-to-cart form on the home page; set NFT_PDP").not.toBeNull();
  await page.goto(path!, { waitUntil: "domcontentloaded" });
  const name = (await page.locator("h1").first().innerText()).trim();
  product = { path: path!, name };
  return product;
}

/**
 * Add the product to the cart from its page and wait for the mini cart to list it.
 *
 * @param page The Playwright page.
 * @returns The mini cart's first line.
 */
async function addToCart(page: Page): Promise<Locator> {
  const { path, name } = await shopProduct(page);
  await page.goto(path, { waitUntil: "networkidle" });
  await page.locator("#product-addtocart-form").getByRole("button", { name: /add to (cart|bag)/i }).click();
  const minicart = page.locator('[x-data="nftMinicart"]');
  const line = minicart.locator("li").filter({ hasText: name }).first();
  await expect(line, "the mini cart never listed the added product").toBeAttached();
  if (!(await line.isVisible())) {
    await minicart.getByRole("button", { name: /^(cart|bag)$/i }).click();
  }
  await expect(line).toBeVisible();
  return line;
}

/**
 * Assert every control overlaps the qty field vertically, so none has wrapped onto a row of its own.
 *
 * @param qty The qty field.
 * @param controls The action controls that belong on its row.
 */
async function expectOneRow(qty: Locator, controls: Locator[]): Promise<void> {
  const field = (await qty.boundingBox())!;
  for (const control of controls) {
    const box = (await control.boundingBox())!;
    const name = await control.getAttribute("aria-label") ?? await control.innerText();
    expect(box.y, `"${name}" sits below the qty row`).toBeLessThan(field.y + field.height);
    expect(box.y + box.height, `"${name}" sits above the qty row`).toBeGreaterThan(field.y);
  }
}

/**
 * Assert a control is an icon button: an inline icon, a name that says what it does to which
 * product, a target of at least 24px, a visible focus ring, and a box focus and hover leave alone.
 *
 * @param page The Playwright page.
 * @param control The button or link.
 * @param action The verb its accessible name has to start with.
 */
async function expectIconButton(page: Page, control: Locator, action: RegExp): Promise<void> {
  const { name } = await shopProduct(page);
  await expect(control.locator("svg")).toHaveCount(1);
  await expect(control).toHaveAccessibleName(new RegExp(`^${action.source}\\b.*${escapeRegExp(name)}`, "i"));

  const before = (await control.boundingBox())!;
  expect(before.width).toBeGreaterThanOrEqual(MIN_TARGET);
  expect(before.height).toBeGreaterThanOrEqual(MIN_TARGET);

  // A keypress first, so the programmatic focus that follows counts as keyboard focus.
  await page.keyboard.press("Shift");
  await control.focus();
  const outline = await control.evaluate((el) => {
    const cs = getComputedStyle(el);
    return { style: cs.outlineStyle, width: parseFloat(cs.outlineWidth) };
  });
  expect(outline.style, "no focus ring").not.toBe("none");
  expect(outline.width, "no focus ring").toBeGreaterThanOrEqual(2);

  await control.hover();
  const after = (await control.boundingBox())!;
  expect(after.width).toBe(before.width);
  expect(after.height).toBe(before.height);
}

/**
 * Record layout shifts before any page script runs, so the cart page's first paint is covered.
 *
 * @param page The Playwright page.
 */
async function recordShifts(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const w = window as unknown as { __shifts: number };
    w.__shifts = 0;
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries() as Array<PerformanceEntry & { value: number; hadRecentInput: boolean }>) {
        if (!entry.hadRecentInput) w.__shifts += entry.value;
      }
    }).observe({ type: "layout-shift", buffered: true });
  });
}

for (const skin of SKINS) {
  test.describe(`cart line actions (${skin})`, () => {
    test.skip(
      root === null,
      "No Magento CLI found — set MAGENTO_ROOT, or run this from inside the dev install.",
    );

    test.beforeAll(() => {
      original = original.length ? original : snapshotSkin(root!);
      setSkin(root!, skin);
    });

    for (const viewport of VIEWPORTS) {
      test(`mini cart at ${viewport.width}px keeps qty, update and remove on one row`, async ({ page }) => {
        await page.setViewportSize(viewport);
        const line = await addToCart(page);

        const update = line.locator('button[type="submit"]');
        const remove = line.locator("button[data-item-id]");
        await expectOneRow(line.locator('input[name="item_qty"]'), [update, remove]);
        await expectIconButton(page, update, /update/);
        await expectIconButton(page, remove, /remove/);
      });

      test(`cart page at ${viewport.width}px keeps qty, edit and remove on one row`, async ({ page }) => {
        await page.setViewportSize(viewport);
        await recordShifts(page);
        await addToCart(page);
        await page.goto("/checkout/cart/", { waitUntil: "networkidle" });

        const line = page.locator("main li").filter({ hasText: (await shopProduct(page)).name }).first();
        const edit = line.locator('a[href*="checkout/cart/configure"]');
        const remove = line.locator('button[formaction*="checkout/cart/delete"]');
        await expectOneRow(line.locator(".qty-stepper"), [edit, remove]);
        await expectIconButton(page, edit, /edit/);
        await expectIconButton(page, remove, /remove/);

        const shifts = await page.evaluate(() => (window as unknown as { __shifts: number }).__shifts);
        expect(shifts, "the cart page shifted while it loaded").toBeLessThan(0.01);
      });
    }
  });
}

test.afterAll(() => {
  if (root && original.length) restoreSkin(root, original);
});
