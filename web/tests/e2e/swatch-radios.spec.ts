import type { Page, Request } from "@playwright/test";

import { test, expect } from "./fixtures";

/**
 * Configurable swatches are native radios (okf/decisions/native-inputs-for-pickers.md), so
 * the browser owns the tab stop, arrow keys, the disabled skip, the required check and the
 * no JS post. These assert that behaviour on the live store, not the markup.
 *
 * Sample data sells every size, so the spec empties one option's `products` in the PDP's
 * JSON island. That is how Magento marks an option no buyable variant has, and it keeps
 * the store untouched.
 */
const PDP = "/chaz-kangeroo-hoodie.html";
const LISTING = "/men/tops-men/hoodies-and-sweatshirts-men.html";
const SIZE = "145";
const COLOR = "93";
const XS = "166";
const S = "167";
const M = "168";
const L = "169";
const XL = "170";
const BLACK = "49";

/**
 * Serve the PDP with size M offered by no buyable variant.
 *
 * @param {Page} page
 * @returns {Promise<void>}
 */
async function withSizeMUnavailable(page: Page): Promise<void> {
  await page.route(`**${PDP}`, async (route) => {
    const response = await route.fetch();
    const html = await response.text();
    const emptied = html.replace(
      new RegExp(`("id":"${M}","label":"M","products":)\\[[^\\]]*\\]`),
      "$1[]",
    );
    expect(emptied, "size M option found in the JSON island").not.toBe(html);
    await route.fulfill({ response, body: emptied });
  });
}

/**
 * Hold every add to cart POST, so the spec reads what would post without writing a cart.
 *
 * @param {Page} page
 * @returns {Promise<Request[]>} the intercepted requests, filled as they arrive
 */
async function captureCartPosts(page: Page): Promise<Request[]> {
  const posts: Request[] = [];
  await page.route("**/checkout/cart/add/**", async (route) => {
    posts.push(route.request());
    await route.abort();
  });
  return posts;
}

/**
 * The radio for one option of one attribute on the PDP form.
 *
 * @param {Page} page
 * @param {string} attr attribute id
 * @param {string} option option id
 */
function pdpRadio(page: Page, attr: string, option: string) {
  return page.locator(
    `#product-addtocart-form input[type="radio"][name="super_attribute[${attr}]"][value="${option}"]`,
  );
}

/**
 * The swatch a shopper clicks for one option of one attribute on the PDP form.
 *
 * @param {Page} page
 * @param {string} attr attribute id
 * @param {string} option option id
 */
function pdpSwatch(page: Page, attr: string, option: string) {
  return page.locator(
    `#product-addtocart-form label.c-swatch:has(> input[name="super_attribute[${attr}]"][value="${option}"])`,
  );
}

/**
 * The value of the checked radio in one PDP attribute group, or null.
 *
 * @param {Page} page
 * @param {string} attr attribute id
 * @returns {Promise<string | null>}
 */
async function checkedValue(page: Page, attr: string): Promise<string | null> {
  return page.evaluate(
    (name) =>
      document.querySelector<HTMLInputElement>(`input[name="${name}"]:checked`)
        ?.value ?? null,
    `super_attribute[${attr}]`,
  );
}

/**
 * The option id of the focused element when it is a radio of that group, else null.
 *
 * @param {Page} page
 * @param {string} attr attribute id
 * @returns {Promise<string | null>}
 */
async function focusedIn(page: Page, attr: string): Promise<string | null> {
  return page.evaluate((name) => {
    const el = document.activeElement;
    return el instanceof HTMLInputElement && el.name === name ? el.value : null;
  }, `super_attribute[${attr}]`);
}

for (const viewport of [
  { width: 390, height: 844 },
  { width: 1440, height: 900 },
]) {
  test.describe(`swatch radios at ${viewport.width}`, () => {
    test.use({ viewport });

    test("a group is one tab stop, arrows select and skip an unavailable option", async ({
      page,
      pageErrors,
    }) => {
      await withSizeMUnavailable(page);
      await page.goto(PDP);

      await expect(pdpRadio(page, SIZE, M)).toBeDisabled();
      await expect(pdpRadio(page, SIZE, L)).toBeEnabled();

      // Enter Size backwards from Color: an unchecked group takes focus on its last radio.
      await pdpRadio(page, COLOR, BLACK).focus();
      await page.keyboard.press("Shift+Tab");
      expect(await focusedIn(page, SIZE)).toBe(XL);

      await page.keyboard.press("ArrowLeft");
      expect(await checkedValue(page, SIZE)).toBe(L);
      await page.keyboard.press("ArrowLeft");
      expect(await checkedValue(page, SIZE), "arrow skips the disabled M").toBe(
        S,
      );
      expect(await focusedIn(page, SIZE)).toBe(S);

      // One stop: leaving backwards leaves the group, and Tab comes back on the checked radio.
      await page.keyboard.press("Shift+Tab");
      expect(await focusedIn(page, SIZE)).toBeNull();
      await page.keyboard.press("Tab");
      expect(await focusedIn(page, SIZE)).toBe(S);

      expect(pageErrors).toEqual([]);
    });

    test("required blocks add to cart until every group is chosen", async ({
      page,
    }) => {
      const posts = await captureCartPosts(page);
      await page.goto(PDP);
      const form = page.locator("#product-addtocart-form");

      await form.getByRole("button", { name: /add to cart/i }).click();
      expect(
        await pdpRadio(page, SIZE, XS).evaluate(
          (el: HTMLInputElement) => el.validity.valueMissing,
        ),
      ).toBe(true);
      expect(posts).toHaveLength(0);

      await pdpSwatch(page, SIZE, XS).click();
      await pdpSwatch(page, COLOR, BLACK).click();
      expect(
        await form.evaluate((el: HTMLFormElement) => el.checkValidity()),
      ).toBe(true);
    });

    test("without JavaScript the chosen swatches post as super_attribute", async ({
      browser,
    }) => {
      const context = await browser.newContext({
        javaScriptEnabled: false,
        viewport,
        ignoreHTTPSErrors: true,
      });
      const page = await context.newPage();
      const posts = await captureCartPosts(page);
      await page.goto(PDP);

      await pdpSwatch(page, SIZE, XS).click();
      await pdpSwatch(page, COLOR, BLACK).click();
      await page
        .locator("#product-addtocart-form")
        .getByRole("button", { name: /add to cart/i })
        .click();

      await expect.poll(() => posts.length).toBe(1);
      const body = posts[0].postData() ?? "";
      expect(body).toMatch(
        new RegExp(
          `name="super_attribute\\[${SIZE}\\]"\\r\\n\\r\\n${XS}\\r\\n`,
        ),
      );
      expect(body).toMatch(
        new RegExp(
          `name="super_attribute\\[${COLOR}\\]"\\r\\n\\r\\n${BLACK}\\r\\n`,
        ),
      );
      await context.close();
    });

    test("listing cards keep one radio group per product and attribute", async ({
      page,
    }) => {
      await page.goto(LISTING);
      const groups = await page.evaluate(() =>
        Array.from(document.querySelectorAll("fieldset.c-swatch-group")).map(
          (fieldset) => ({
            names: [
              ...new Set(
                Array.from(
                  fieldset.querySelectorAll<HTMLInputElement>(
                    'input[type="radio"]',
                  ),
                ).map((r) => r.name),
              ),
            ],
            required: fieldset.querySelector("input[required]") !== null,
          }),
        ),
      );

      expect(groups.length).toBeGreaterThan(1);
      for (const group of groups) {
        expect(group.names).toHaveLength(1);
        expect(group.names[0]).toMatch(/^nft-card-\d+-\d+$/);
        expect(group.required).toBe(false);
      }
      const names = groups.map((g) => g.names[0]);
      expect(new Set(names).size).toBe(names.length);
    });
  });
}
