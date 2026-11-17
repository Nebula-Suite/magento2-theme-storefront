import { expect, type Page } from '@playwright/test';
import { test } from './fixtures';

/**
 * Listing to PDP view transition (#496 step 7b). Store-gated.
 *
 * The witness is the browser itself: the new page's `pagereveal` carries a
 * `viewTransition` only when both documents opted in, its `ready` rejects when
 * the transition is skipped (a duplicate name does that silently), and the
 * product image group is a running animation only when a name pair matched.
 */
type Reveal = { transition: boolean; ready: boolean; imageAnimated: boolean };

const LISTING = '/catalogsearch/result/?q=bag';

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as unknown as { __reveal: Promise<Reveal> };
    w.__reveal = new Promise((resolve) => {
      window.addEventListener('pagereveal', (event) => {
        const vt = (event as PageRevealEvent).viewTransition;
        if (!vt) {
          resolve({ transition: false, ready: false, imageAnimated: false });
          return;
        }
        vt.ready.then(
          () =>
            resolve({
              transition: true,
              ready: true,
              imageAnimated: document
                .getAnimations()
                .some((a) =>
                  String((a.effect as KeyframeEffect | null)?.pseudoElement).includes('nft-product-image'),
                ),
            }),
          () => resolve({ transition: true, ready: false, imageAnimated: false }),
        );
      });
    });
  });
});

async function followFirstCard(page: Page): Promise<Reveal> {
  await page.goto(LISTING, { waitUntil: 'load' });
  const card = page.locator('main a[href$=".html"]:has(img)').first();
  await card.scrollIntoViewIfNeeded();
  await Promise.all([page.waitForURL(/\.html/), card.click()]);
  return readReveal(page);
}

function readReveal(page: Page): Promise<Reveal> {
  return page.evaluate(() => (window as unknown as { __reveal: Promise<Reveal> }).__reveal);
}

/** A script navigation: a same-origin view transition, unlike `page.goto`. */
async function navigateTo(page: Page, url: string): Promise<Reveal> {
  const path = new URL(url, page.url()).pathname;
  await Promise.all([
    page.waitForURL((current) => current.pathname === path),
    page.evaluate((target) => location.assign(target), url),
  ]);
  return readReveal(page);
}

for (const width of [390, 1440]) {
  test.describe(`at ${width}px`, () => {
    test.use({ viewport: { width, height: 900 } });

    test('the card image morphs into the PDP main image', async ({ page, pageErrors }) => {
      const reveal = await followFirstCard(page);
      expect(reveal).toEqual({ transition: true, ready: true, imageAnimated: true });
      expect(pageErrors).toEqual([]);
    });

    test('leaving a PDP for the cart shows no image snapshot', async ({ page }) => {
      await followFirstCard(page);
      const reveal = await navigateTo(page, '/checkout/cart/');
      expect(reveal).toEqual({ transition: true, ready: true, imageAnimated: false });
    });

    test('arriving at a PDP from the cart shows the image at once', async ({ page }) => {
      await page.goto(LISTING, { waitUntil: 'load' });
      const product = await page.locator('main a[href$=".html"]:has(img)').first().getAttribute('href');
      await page.goto('/checkout/cart/', { waitUntil: 'load' });
      const reveal = await navigateTo(page, product ?? '');
      expect(reveal).toEqual({ transition: true, ready: true, imageAnimated: false });
    });

    test('reduced motion gets no transition', async ({ page }) => {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      const reveal = await followFirstCard(page);
      expect(reveal.transition).toBe(false);
    });
  });
}
