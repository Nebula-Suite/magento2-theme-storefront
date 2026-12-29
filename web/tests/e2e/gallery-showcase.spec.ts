import type { Page } from '@playwright/test';

import { test, expect, readStorefrontState } from './fixtures';

/**
 * PDP gallery `showcase` layout: media type tabs and a
 * 360 frame sequence, and hover zoom beside the stage. No frame is requested before the
 * 360 tab first opens, dragging and the arrow keys turn the product, the tabs work from
 * the keyboard, and the full-size photo loads on mouse hover only.
 *
 * Needs a product with photos and 360 frames, and the store's
 * `nebula_storefront/components/gallery_variant` set to `showcase`. Seed one first:
 *
 *   php <Nebula-Suite/frontend checkout>/dev/seed-gallery-test-data.php <shop root>
 */
const PATH = process.env.STOREFRONT_GALLERY_SHOWCASE_PATH || '/nft-gallery-showcase.html';

/**
 * Loads the showcase product, waits for Alpine and reads the spin frame URLs from
 * the showcase island.
 *
 * @param page the page to load the product on
 * @param requested collects every URL the page requests, from before navigation
 * @returns the spin frame URLs in turning order
 */
async function openShowcase(page: Page, requested: string[] = []): Promise<string[]> {
    page.on('request', (request) => requested.push(request.url()));
    const response = await page.goto(PATH);
    expect(response?.status(), `${PATH} missing; run dev/seed-gallery-test-data.php`).toBe(200);
    await page.waitForFunction(() => 'Alpine' in window);
    await expect(page.locator('.gallery'), 'gallery_variant is not showcase').toHaveClass(/gallery--showcase/);
    const frames = await page.locator('.gallery > script[data-showcase]').evaluate(
        (island) => ((JSON.parse(island.textContent || '{}') as { spin?: Array<{ main: string }> }).spin || [])
            .map((frame) => new URL(frame.main, location.href).href),
    );
    expect(frames.length, 'the product has no 360 frames').toBeGreaterThan(2);
    return frames;
}

/**
 * The first photo's full-size URL, from the gallery island.
 *
 * @param page the page holding the gallery
 * @returns the absolute URL the hover zoom and the lightbox load
 */
async function firstFull(page: Page): Promise<string> {
    const full = await page.locator('.gallery > script[type="application/json"]:not([data-showcase])').evaluate(
        (island) => {
            const first = (JSON.parse(island.textContent || '[]') as Array<{ main: string; full?: string }>)[0];
            return first ? new URL(first.full || first.main, location.href).href : '';
        },
    );
    expect(full, 'the product has no photos').not.toBe('');
    return full;
}

/**
 * The stage's current frame number, as the slider reports it.
 *
 * @param page the page holding the gallery
 * @returns the zero based frame index
 */
async function spinIndex(page: Page): Promise<number> {
    return Number(await page.locator('.gallery-spin > [role="slider"]').getAttribute('aria-valuenow'));
}

test.describe('showcase gallery', () => {
    test.use({ viewport: { width: 1440, height: 900 } });

    test('no 360 frame loads before the 360 tab opens', async ({ page }) => {
        const requested: string[] = [];
        const frames = await openShowcase(page, requested);
        await page.waitForLoadState('networkidle');
        expect(requested.filter((url) => frames.includes(url))).toEqual([]);
        await expect(page.locator('.gallery-spin img')).not.toHaveAttribute('src', /.+/);

        await page.getByRole('tab', { name: '360°' }).click();
        await expect(page.locator('.gallery-spin > [role="slider"]')).toBeVisible();
        await expect(page.locator('.gallery-spin img')).toHaveAttribute('src', frames[0]);
        await expect.poll(() => frames.filter((url) => requested.includes(url)).length).toBe(frames.length);
        expect((await readStorefrontState(page)).scriptCsp).toEqual([]);
    });

    test('dragging and the arrow keys turn the product, wrapping both ways', async ({ page }) => {
        const frames = await openShowcase(page);
        await page.getByRole('tab', { name: '360°' }).click();
        const stage = page.locator('.gallery-spin > [role="slider"]');
        await expect(stage).toBeVisible();

        await stage.focus();
        await page.keyboard.press('ArrowRight');
        expect(await spinIndex(page)).toBe(1);
        await expect(page.locator('.gallery-spin img')).toHaveAttribute('src', frames[1]);
        await page.keyboard.press('ArrowLeft');
        await page.keyboard.press('ArrowLeft');
        expect(await spinIndex(page)).toBe(frames.length - 1);
        await page.keyboard.press('Home');
        expect(await spinIndex(page)).toBe(0);
        await expect(stage).toHaveAttribute('aria-valuetext', `Frame 1 of ${frames.length}`);

        // One stage width is one full turn, so a quarter width drag left moves a quarter of the frames forward.
        const box = (await stage.boundingBox())!;
        const y = box.y + box.height / 2;
        await page.mouse.move(box.x + box.width * 0.75, y);
        await page.mouse.down();
        await page.mouse.move(box.x + box.width * 0.5, y, { steps: 5 });
        await page.mouse.up();
        expect(await spinIndex(page)).toBe(Math.round(frames.length / 4));
        await expect(page.locator('.gallery-spin img')).toHaveAttribute('src', frames[Math.round(frames.length / 4)]);
    });

    test('the tabs are one tab stop and arrow keys switch them', async ({ page }) => {
        await openShowcase(page);
        const tabs = page.getByRole('tab');
        const photos = page.getByRole('tab', { name: 'Photos' });
        const spin = page.getByRole('tab', { name: '360°' });
        await expect(page.locator('[role="tab"][tabindex="0"]')).toHaveCount(1);
        await expect(photos).toHaveAttribute('aria-selected', 'true');

        await photos.focus();
        await page.keyboard.press('ArrowRight');
        await expect(spin).toBeFocused();
        await expect(spin).toHaveAttribute('aria-selected', 'true');
        await expect(spin).toHaveAttribute('tabindex', '0');
        await expect(photos).toHaveAttribute('tabindex', '-1');
        await expect(page.locator('.gallery-spin')).toBeVisible();

        await page.keyboard.press('End');
        await expect(tabs.last()).toBeFocused();
        await page.keyboard.press('Home');
        await expect(photos).toBeFocused();
        await expect(photos).toHaveAttribute('aria-selected', 'true');
        await expect(page.locator('.gallery-spin')).toBeHidden();
        await expect(page.locator('.gallery-frame')).toBeVisible();
    });
});

test.describe('showcase hover zoom, desktop mouse', () => {
    test.use({ viewport: { width: 1440, height: 900 } });

    test('the full-size photo loads on hover only, in a pane beside the stage', async ({ page }) => {
        const requested: string[] = [];
        await openShowcase(page, requested);
        const full = await firstFull(page);
        await page.waitForLoadState('networkidle');
        const pane = page.locator('.gallery-hover-zoom');
        expect(requested.filter((url) => url === full), 'full size requested before any hover').toEqual([]);
        await expect(pane.locator('img')).not.toHaveAttribute('src', /.+/);
        await expect(pane).toBeHidden();

        const stage = (await page.locator('.gallery-track').boundingBox())!;
        await page.mouse.move(stage.x + stage.width * 0.25, stage.y + stage.height * 0.25);
        await page.mouse.move(stage.x + stage.width * 0.3, stage.y + stage.height * 0.3);
        await expect(pane).toBeVisible();
        await expect(pane.locator('img')).toHaveAttribute('src', full);
        await expect.poll(() => requested.filter((url) => url === full).length).toBe(1);

        const box = (await pane.boundingBox())!;
        expect(box.x, 'the pane sits beside the stage, not over it').toBeGreaterThanOrEqual(stage.x + stage.width);
        expect(Math.round(box.width)).toBe(Math.round(stage.width));

        await page.mouse.move(stage.x + stage.width + box.width + 50, stage.y + stage.height + 400);
        await expect(pane).toBeHidden();
        await page.mouse.move(stage.x + stage.width * 0.6, stage.y + stage.height * 0.6);
        await page.mouse.move(stage.x + stage.width * 0.7, stage.y + stage.height * 0.7);
        await expect(pane).toBeVisible();
        await page.waitForLoadState('networkidle');
        expect(requested.filter((url) => url === full), 'full size requested again on the second hover').toHaveLength(1);
        expect((await readStorefrontState(page)).scriptCsp).toEqual([]);
    });
});

test.describe('showcase hover zoom, touch', () => {
    test.use({ viewport: { width: 1440, height: 900 }, hasTouch: true, isMobile: true });

    test('a coarse pointer never shows the pane or loads the full size', async ({ page }) => {
        const requested: string[] = [];
        await openShowcase(page, requested);
        const full = await firstFull(page);
        expect(await page.evaluate(() => matchMedia('(hover: hover) and (pointer: fine)').matches)).toBe(false);

        const stage = (await page.locator('.gallery-track').boundingBox())!;
        await page.mouse.move(stage.x + stage.width * 0.25, stage.y + stage.height * 0.25);
        await page.mouse.move(stage.x + stage.width * 0.5, stage.y + stage.height * 0.5);
        await page.waitForLoadState('networkidle');
        await expect(page.locator('.gallery-hover-zoom')).toBeHidden();
        expect(requested.filter((url) => url === full)).toEqual([]);
    });
});

test.describe('showcase focal point', () => {
    for (const { width, ratio } of [{ width: 390, ratio: 4 / 5 }, { width: 1440, ratio: 1 }]) {
        test(`the frame is ${ratio === 1 ? 'square' : '4:5'} at ${width} and the labelled photo keeps its focal point`, async ({ page }) => {
            await page.setViewportSize({ width, height: 900 });
            await openShowcase(page);
            const box = await page.locator('.gallery-frame').boundingBox();
            expect(box && box.width / box.height).toBeCloseTo(ratio, 2);

            const media = page.locator('.gallery-slide .gallery-media');
            await expect(media.nth(0)).toHaveCSS('object-position', '50% 50%');
            await expect(media.nth(1)).toHaveCSS('object-position', '80% 30%');
            await expect(media.nth(1)).toHaveCSS('object-fit', 'cover');
            await expect(media.nth(1)).toHaveAttribute('alt', 'Photo 2');
            expect((await readStorefrontState(page)).csp).toEqual([]);
        });
    }
});
