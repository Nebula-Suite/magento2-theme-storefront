import type { Page } from '@playwright/test';

import { test, expect, readStorefrontState } from './fixtures';

/**
 * PDP gallery layout: the thumbnail rail is server
 * rendered, so nothing shifts once Alpine starts, and on desktop the rail never
 * runs past the main image. Navigation (step 3): prev/next, swipe and arrow keys
 * on the stage, the rail and the lightbox. Screen reader semantics (step 4):
 * carousel roles, the current thumbnail, inert off-screen slides and the live region.
 * Lightbox zoom (step 7c): pinch, buttons and keys magnify and pan the image by
 * transform only, and it resets on a new image and on close.
 *
 * Needs a product with more images than the rail fits beside the main image.
 * Luma sample data has at most five, so the Playwright run seeds one first
 * (`gallery-seed.setup.ts`). To seed by hand:
 *
 *   php <Nebula-Suite/frontend checkout>/dev/seed-gallery-test-data.php <shop root>
 *
 * Layout specific tests run for the layout named in `STOREFRONT_GALLERY_LAYOUT` (default
 * `rail`), which must match the store's `nebula_storefront/components/gallery_variant`.
 * The stacked layouts (`stack`, `stack-index`, `grid`, `hero-grid`, steps 5 to 7 of #504) have no
 * thumbnail rail, so the rail and navigation tests skip for them.
 */
const PATH = process.env.STOREFRONT_GALLERY_PATH || '/nft-gallery-many.html';
const LAYOUT = process.env.STOREFRONT_GALLERY_LAYOUT || 'rail';
const MIN_THUMBS = 6;
const STACKED = ['stack', 'stack-index', 'grid', 'hero-grid'].includes(LAYOUT);

/**
 * Cumulative layout shift of the whole page, from first paint until Alpine has
 * started and the page has settled. Page wide, not only the gallery: on mobile a
 * late rail moves the content below the gallery, not the gallery itself.
 *
 * @param page the page to load the product on
 * @returns the page's cumulative layout shift
 */
async function pageShift(page: Page): Promise<number> {
    await page.addInitScript(() => {
        const w = window as unknown as { __shift: number };
        w.__shift = 0;
        new PerformanceObserver((list) => {
            for (const entry of list.getEntries() as unknown as Array<{ value: number; hadRecentInput: boolean }>) {
                if (!entry.hadRecentInput) {
                    w.__shift += entry.value;
                }
            }
        }).observe({ type: 'layout-shift', buffered: true });
    });
    const response = await page.goto(PATH, { waitUntil: 'load' });
    expect(response?.status(), `${PATH} missing; run dev/seed-gallery-test-data.php`).toBe(200);
    await page.waitForFunction(() => 'Alpine' in window);
    await page.waitForTimeout(1000);
    return page.evaluate(() => (window as unknown as { __shift: number }).__shift);
}

for (const viewport of [
    { width: 390, height: 844 },
    { width: 1440, height: 900 },
]) {
    test.describe(`gallery at ${viewport.width}px`, () => {
        test.use({ viewport });

        test('the page does not shift when Alpine starts', async ({ page }) => {
            expect(await pageShift(page)).toBeLessThan(0.001);
        });
    });
}

test.describe('server-rendered thumbnails', () => {
    test.use({ javaScriptEnabled: false, viewport: { width: 1440, height: 900 } });
    test.skip(LAYOUT === 'slider', 'the slider has no thumbnails');
    test.skip(STACKED, 'stacked layouts have no thumbnail rail');

    test('the rail and its images are in the HTML before any script runs', async ({ page }) => {
        await page.goto(PATH);
        const thumbs = page.locator('.gallery-thumbs .gallery-thumb');
        expect(await thumbs.count()).toBeGreaterThanOrEqual(MIN_THUMBS);
        await expect(thumbs.first()).toBeVisible();
        await expect(thumbs.first().locator('img')).toHaveAttribute('src', /\S/);
    });
});

test.describe('desktop rail', () => {
    test.use({ viewport: { width: 1440, height: 900 } });
    test.skip(LAYOUT !== 'rail', 'STOREFRONT_GALLERY_LAYOUT is not rail');

    test('stays within the main image and scrolls to the last thumbnail', async ({ page }) => {
        await page.goto(PATH);
        await page.waitForFunction(() => 'Alpine' in window);
        const frame = await page.locator('.gallery-frame').boundingBox();
        const rail = page.locator('.gallery-thumbs');
        const railBox = await rail.boundingBox();
        expect(frame && railBox).toBeTruthy();
        expect(railBox!.y + railBox!.height).toBeLessThanOrEqual(frame!.y + frame!.height + 1);

        const last = rail.locator('.gallery-thumb').last();
        await last.focus();
        const lastBox = await last.boundingBox();
        expect(lastBox!.y + lastBox!.height).toBeLessThanOrEqual(frame!.y + frame!.height + 1);
        await last.click();
        await expect(last).toHaveAttribute('data-active');
    });
});

test.describe('thumbs-below layout', () => {
    test.use({ viewport: { width: 1440, height: 900 } });
    test.skip(LAYOUT !== 'thumbs-below', 'STOREFRONT_GALLERY_LAYOUT is not thumbs-below');

    test('puts the thumbnail row under a full width main image on a two column page', async ({ page }) => {
        await page.goto(PATH);
        await page.waitForFunction(() => 'Alpine' in window);
        const gallery = page.locator('.gallery');
        await expect(gallery).toHaveClass(/(^|\s)gallery--thumbs-below(\s|$)/);
        await expect(page.locator('.c-pdp')).toHaveClass(/(^|\s)c-pdp--gallery-thumbs-below(\s|$)/);

        const media = (await page.locator('.c-pdp > div:first-of-type').boundingBox())!;
        const info = (await page.locator('.c-pdp > div:last-of-type').boundingBox())!;
        expect(info.x, 'the page is two columns').toBeGreaterThan(media.x + media.width - 1);

        const galleryBox = (await gallery.boundingBox())!;
        const frame = (await page.locator('.gallery-frame').boundingBox())!;
        const rail = (await page.locator('.gallery-thumbs').boundingBox())!;
        expect(Math.abs(frame.width - galleryBox.width)).toBeLessThanOrEqual(1);
        expect(rail.y).toBeGreaterThanOrEqual(frame.y + frame.height);
        expect(Math.abs(rail.x - frame.x)).toBeLessThanOrEqual(1);
        expect(rail.width).toBeGreaterThan(rail.height);
    });
});

test.describe('stacked layouts at 1440px', () => {
    test.use({ viewport: { width: 1440, height: 900 } });
    test.skip(!STACKED, 'STOREFRONT_GALLERY_LAYOUT is not a stacked layout');

    test('lays every slide out at once beside a sticky info column', async ({ page }) => {
        await openGallery(page);
        const gallery = page.locator('.gallery');
        await expect(gallery).toHaveClass(/(^|\s)gallery--stacked(\s|$)/);
        await expect(page.locator('.c-pdp')).toHaveClass(new RegExp(`(^|\\s)c-pdp--gallery-${LAYOUT}(\\s|$)`));
        if (LAYOUT === 'stack-index') {
            await expect(page.locator('.gallery-thumbs')).toBeVisible();
        } else {
            await expect(page.locator('.gallery-thumbs')).toBeHidden();
        }
        await expect(page.locator('.gallery-nav').first()).toBeHidden();

        const slides = page.locator('.gallery-track .gallery-slide:visible');
        const count = await slides.count();
        expect(count).toBeGreaterThanOrEqual(MIN_THUMBS);
        const boxes = await slides.evaluateAll((els) => els.map((el) => el.getBoundingClientRect().toJSON()));
        expect(slidesPerRow(boxes), 'slides per row').toBe(['grid', 'hero-grid'].includes(LAYOUT) ? 2 : 1);
        if (LAYOUT === 'hero-grid') {
            expect(boxes[0].width, 'the hero spans both columns').toBeGreaterThan(boxes[1].width * 1.9);
            expect(boxes[1].y, 'the rest starts under the hero').toBeGreaterThan(boxes[0].y + boxes[0].height - 1);
        }
        expect(boxes[boxes.length - 1].y).toBeGreaterThan(boxes[0].y + boxes[0].height - 1);
        await expect(slides.locator('[inert]')).toHaveCount(0);
        expect(await slides.evaluateAll((els) => els.filter((el) => el.inert).length)).toBe(0);

        const info = page.locator('.c-pdp > div:last-of-type');
        const infoTop = (await info.boundingBox())!.y;
        await page.mouse.wheel(0, 400);
        await expect.poll(async () => (await info.boundingBox())!.y).toBeLessThan(infoTop - 1);
        const stuck = (await info.boundingBox())!.y;
        await page.mouse.wheel(0, 400);
        await expect.poll(async () => (await info.boundingBox())!.y, 'the info column stays in view').toBe(stuck);
    });

    test('only the first image is eager and high priority, so it stays the LCP candidate', async ({ page }) => {
        await openGallery(page);
        const images = page.locator('.gallery-track .gallery-slide:visible img');
        const attrs = await images.evaluateAll((els) =>
            els.map((el) => [el.getAttribute('loading'), el.getAttribute('fetchpriority')]),
        );
        expect(attrs[0]).toEqual(['eager', 'high']);
        expect(attrs.slice(1).every(([loading, priority]) => loading === 'lazy' && priority !== 'high')).toBe(true);
    });

    test('a slide opens the lightbox on its own image', async ({ page }) => {
        await openGallery(page);
        const slides = page.locator('.gallery-track .gallery-slide:visible');
        const count = await slides.count();
        await slides.nth(2).locator('button').click();
        const dialog = page.locator('dialog.lightbox');
        await expect(dialog).toBeVisible();
        await expect(dialog).toContainText(`3 of ${count}`);
    });

    test('a variant image set replaces the stack, and the reset brings the product set back', async ({ page }) => {
        await openGallery(page);
        const slides = page.locator('.gallery-track .gallery-slide:visible');
        const productCount = await slides.count();
        const sources = await slides.locator('img').evaluateAll((els) =>
            els.slice(0, 3).map((el) => (el as HTMLImageElement).currentSrc),
        );
        expect(sources).toHaveLength(3);

        await page.evaluate((mains) => {
            window.dispatchEvent(
                new CustomEvent('nft-variant-images', {
                    detail: { images: mains.map((main, i) => ({ main, thumb: main, caption: `Variant ${i + 1}` })) },
                }),
            );
        }, sources);
        await expect(slides).toHaveCount(3);
        await expect(page.locator('.gallery')).toHaveClass(/(^|\s)gallery--stacked(\s|$)/);
        const boxes = await slides.evaluateAll((els) => els.map((el) => el.getBoundingClientRect().toJSON()));
        expect(slidesPerRow(boxes), 'slides per row').toBe(['grid', 'hero-grid'].includes(LAYOUT) ? 2 : 1);

        await page.evaluate(() => window.dispatchEvent(new CustomEvent('nft-variant-images-reset')));
        await expect(slides).toHaveCount(productCount);
    });
});

test.describe('stack-index layout at 1440px', () => {
    test.use({ viewport: { width: 1440, height: 900 } });
    test.skip(LAYOUT !== 'stack-index', 'STOREFRONT_GALLERY_LAYOUT is not stack-index');

    /**
     * Index of the one thumbnail carrying aria-current, or -1 when not exactly one does.
     *
     * @param page the page
     * @returns the index
     */
    const currentThumb = (page: Page) =>
        page.locator('.gallery-thumb:visible').evaluateAll((els) => {
            const current = els.flatMap((el, i) => (el.getAttribute('aria-current') === 'true' ? [i] : []));
            return current.length === 1 ? current[0] : -1;
        });

    /**
     * Whether slide n sits in the upper half of the viewport, where the scroll spy reads.
     *
     * @param page the page
     * @param n the slide index
     * @returns true once it does
     */
    const slideInView = (page: Page, n: number) =>
        page.locator('.gallery-track .gallery-slide:visible').nth(n).evaluate((el) => {
            const box = el.getBoundingClientRect();
            return box.top <= innerHeight * 0.4 && box.bottom >= innerHeight * 0.4;
        });

    test('the index stands beside the stack and stays in view while the page scrolls', async ({ page }) => {
        await openGallery(page);
        const index = page.locator('.gallery-thumbs');
        const stack = page.locator('.gallery-track');
        const [indexBox, stackBox] = [(await index.boundingBox())!, (await stack.boundingBox())!];
        expect(indexBox.x + indexBox.width, 'index on the inline-start side').toBeLessThanOrEqual(stackBox.x);
        expect(await page.locator('.gallery-thumb:visible').count()).toBeGreaterThanOrEqual(MIN_THUMBS);

        await page.mouse.wheel(0, 1500);
        await expect.poll(async () => (await index.boundingBox())!.y, 'sticky').toBeGreaterThanOrEqual(0);
        await expect.poll(async () => (await index.boundingBox())!.y).toBeLessThan(100);
    });

    test('the image in view is the current one in the index while scrolling', async ({ page }) => {
        await openGallery(page);
        expect(await currentThumb(page)).toBe(0);
        const slides = page.locator('.gallery-track .gallery-slide:visible');
        for (const n of [2, 4, 1]) {
            await slides.nth(n).evaluate((el) => el.scrollIntoView({ block: 'start', behavior: 'instant' }));
            await expect.poll(() => currentThumb(page), `slide ${n} in view`).toBe(n);
        }
    });

    test('a click in the index scrolls its image into view and keeps it current', async ({ page }) => {
        await openGallery(page);
        await page.locator('.gallery-thumb:visible').nth(4).click();
        await expect.poll(() => slideInView(page, 4)).toBe(true);
        await expect.poll(() => currentThumb(page)).toBe(4);
        await page.waitForTimeout(500);
        expect(await currentThumb(page), 'no slide passed on the way takes over').toBe(4);
    });

    test('the index is reached by Tab and the arrow keys move through it', async ({ page }) => {
        await openGallery(page);
        const thumbs = page.locator('.gallery-thumb:visible');
        const onThumb = () => page.evaluate(() => document.activeElement?.classList.contains('gallery-thumb') ?? false);
        for (let i = 0; i < 80 && !(await onThumb()); i++) {
            await page.keyboard.press('Tab');
        }
        expect(await onThumb(), 'Tab reaches the index').toBe(true);
        // Tabbing scrolls the page, so the spy may have moved the one tab stop off the first thumbnail; the arrows wrap.
        const start = await thumbs.evaluateAll((all) => all.indexOf(document.activeElement as HTMLElement));
        await page.keyboard.press('ArrowDown');
        await page.keyboard.press('ArrowDown');
        const target = (start + 2) % (await thumbs.count());
        await expect(thumbs.nth(target)).toBeFocused();
        await expect.poll(() => slideInView(page, target)).toBe(true);
        await expect.poll(() => currentThumb(page)).toBe(target);
    });

    test('an arrow key steps from the focused thumbnail, not from the slide the scroll spy chose', async ({ page }) => {
        await openGallery(page);
        const thumbs = page.locator('.gallery-thumb:visible');
        await thumbs.nth(0).focus();
        await page.locator('.gallery-slide').nth(4).scrollIntoViewIfNeeded();
        await expect.poll(() => currentThumb(page)).toBe(4);
        await expect(thumbs.nth(0)).toBeFocused();
        await page.keyboard.press('ArrowDown');
        await expect(thumbs.nth(1)).toBeFocused();
        await expect.poll(() => currentThumb(page)).toBe(1);
    });
});

test.describe('stacked layouts at 390px', () => {
    test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    test.skip(!STACKED, 'STOREFRONT_GALLERY_LAYOUT is not a stacked layout');

    test('are a swipe track with a counter instead of thumbnails', async ({ page }) => {
        await openGallery(page);
        await expect(page.locator('.gallery')).toHaveClass(/(^|\s)gallery--mobile-slider(\s|$)/);
        await expect(page.locator('.gallery-thumbs')).toBeHidden();
        const counter = page.locator('.gallery-counter:visible');
        await expect(counter).toBeVisible();
        const count = await page.locator('.gallery-track .gallery-slide:visible').count();
        await expect(counter).toHaveText(`1 of ${count}`);

        await page.locator('.gallery-track').evaluate((el) => el.scrollTo({ left: el.clientWidth, behavior: 'instant' }));
        await expectSlideInView(page, 1);
        await expect(counter).toHaveText(`2 of ${count}`);
    });
});

/**
 * The most slides that share a row, from the slides' boxes.
 *
 * @param boxes Bounding boxes of the visible slides.
 * @returns The largest number of slides at one vertical position.
 */
function slidesPerRow(boxes: DOMRect[]): number {
    const rows = new Map<number, number>();
    for (const b of boxes) {
        rows.set(Math.round(b.y), (rows.get(Math.round(b.y)) ?? 0) + 1);
    }
    return Math.max(...rows.values());
}

/**
 * Loads the gallery product and waits for Alpine.
 *
 * @param page the page to load the product on
 */
async function openGallery(page: Page): Promise<void> {
    const response = await page.goto(PATH);
    expect(response?.status(), `${PATH} missing; run dev/seed-gallery-test-data.php`).toBe(200);
    await page.waitForFunction(() => 'Alpine' in window);
}

/**
 * Waits until the track has settled on the given slide.
 *
 * @param page the page holding the gallery
 * @param index the slide expected in view
 */
async function expectSlideInView(page: Page, index: number): Promise<void> {
    const track = page.locator('.gallery-track');
    await expect
        .poll(() => track.evaluate((el) => Math.abs(el.scrollLeft) / el.clientWidth), { timeout: 3000 })
        .toBe(index);
}

/**
 * Opens the lightbox from the zoom button.
 *
 * @param page the page holding the gallery
 * @returns the open dialog
 */
async function openLightbox(page: Page) {
    await openGallery(page);
    await page.locator('.gallery-zoom').click();
    const dialog = page.locator('dialog.lightbox');
    await expect(dialog).toBeVisible();
    return dialog;
}

/**
 * Box of the lightbox viewport once the dialog has stopped growing: its thumbnails
 * load lazily and the dialog is centred, so the viewport moves until they are in.
 *
 * @param page the page holding the lightbox
 * @returns the settled box
 */
async function settledViewportBox(page: Page) {
    const frame = page.locator('.lightbox-stage > div');
    let previous = '';
    await expect
        .poll(async () => {
            const box = await frame.boundingBox();
            const key = JSON.stringify(box);
            const settled = key === previous && (box?.height ?? 0) > 0;
            previous = key;
            return settled;
        }, { timeout: 5000, intervals: [250] })
        .toBe(true);
    return frame.boundingBox();
}

/**
 * Settled magnification of the lightbox image, read from its computed transform.
 *
 * @param page the page holding the lightbox
 * @param expected the scale to wait for
 */
async function expectScale(page: Page, expected: number): Promise<void> {
    await expect
        .poll(() => page.locator('.lightbox-stage img').evaluate((el) => {
            const transform = getComputedStyle(el).transform;
            return transform === 'none' ? 1 : Math.round(new DOMMatrix(transform).a * 100) / 100;
        }), { timeout: 3000 })
        .toBe(expected);
}

for (const viewport of [
    { width: 390, height: 844 },
    { width: 1440, height: 900 },
]) {
    test.describe(`gallery navigation at ${viewport.width}px`, () => {
        test.use({ viewport, hasTouch: viewport.width < 1024, isMobile: viewport.width < 1024 });
        test.skip(STACKED, 'stacked layouts have no thumbnail rail');

        test('prev and next move the stage and the active thumbnail, and wrap', async ({ page }) => {
            await openGallery(page);
            const thumbs = page.locator('.gallery-thumbs .gallery-thumb');
            const count = await thumbs.count();
            expect(count).toBeGreaterThanOrEqual(MIN_THUMBS);

            await page.locator('.gallery-frame .gallery-nav--next').click();
            await expect(thumbs.nth(1)).toHaveAttribute('data-active');
            await expectSlideInView(page, 1);

            await page.locator('.gallery-frame .gallery-nav--prev').click();
            await page.locator('.gallery-frame .gallery-nav--prev').click();
            await expect(thumbs.nth(count - 1)).toHaveAttribute('data-active');
            await expectSlideInView(page, count - 1);
            expect((await readStorefrontState(page)).scriptCsp).toEqual([]);
        });

        test('arrow keys on the stage step through the images', async ({ page }) => {
            await openGallery(page);
            const thumbs = page.locator('.gallery-thumbs .gallery-thumb');
            await page.locator('.gallery-track').focus();
            await page.keyboard.press('ArrowRight');
            await expect(thumbs.nth(1)).toHaveAttribute('data-active');
            await page.keyboard.press('End');
            await expect(thumbs.last()).toHaveAttribute('data-active');
            await expectSlideInView(page, (await thumbs.count()) - 1);
        });

        test('the rail is one tab stop and arrow keys move focus along it', async ({ page }) => {
            test.skip(LAYOUT === 'slider', 'the slider has no thumbnails');
            await openGallery(page);
            const thumbs = page.locator('.gallery-thumbs .gallery-thumb');
            await expect(page.locator('.gallery-thumbs .gallery-thumb[tabindex="0"]')).toHaveCount(1);
            await thumbs.first().focus();
            await page.keyboard.press('ArrowRight');
            await expect(thumbs.nth(1)).toBeFocused();
            await expect(thumbs.nth(1)).toHaveAttribute('data-active');
            await expect(thumbs.nth(1)).toHaveAttribute('tabindex', '0');
            await expect(thumbs.first()).toHaveAttribute('tabindex', '-1');
        });

        test('the lightbox steps with arrow keys and counts "N of M"', async ({ page }) => {
            await openGallery(page);
            const count = await page.locator('.gallery-thumbs .gallery-thumb').count();
            await page.locator('.gallery-zoom').focus();
            await page.keyboard.press('Enter');
            const dialog = page.locator('dialog.lightbox');
            await expect(dialog).toBeVisible();
            const media = dialog.locator('.lightbox-stage img');
            const first = await media.getAttribute('src');
            await expect(dialog.locator('p')).toHaveText(`1 of ${count}`);
            await page.keyboard.press('ArrowRight');
            await expect(dialog.locator('p')).toHaveText(`2 of ${count}`);
            await expect(media).not.toHaveAttribute('src', first ?? '');
            await dialog.locator('.gallery-nav--prev').click();
            await dialog.locator('.gallery-nav--prev').click();
            await expect(dialog.locator('p')).toHaveText(`${count} of ${count}`);
        });

        test('the lightbox closes from its close button and a backdrop click', async ({ page }) => {
            const dialog = await openLightbox(page);
            await dialog.locator('.lightbox-close').click();
            await expect(dialog).toBeHidden();
            await page.locator('.gallery-zoom').click();
            await expect(dialog).toBeVisible();
            await page.mouse.click(4, 4);
            await expect(dialog).toBeHidden();
        });

        test('the lightbox zooms with buttons and keys, pans, and resets', async ({ page }) => {
            const dialog = await openLightbox(page);
            const before = await settledViewportBox(page);
            const zoomIn = dialog.getByRole('button', { name: 'Zoom in' });
            const zoomOut = dialog.getByRole('button', { name: 'Zoom out' });
            await expect(zoomOut).toBeDisabled();

            await zoomIn.click();
            await expectScale(page, 2);
            expect(await settledViewportBox(page)).toEqual(before);
            await page.keyboard.press('+');
            await expectScale(page, 3);
            await page.keyboard.press('-');
            await expectScale(page, 2);

            // Zoomed in, the arrows pan rather than change the image.
            await page.keyboard.press('ArrowRight');
            await expect(dialog.locator('p')).toHaveText(/^1 of/);

            await dialog.locator('.gallery-nav--next').click();
            await expect(dialog.locator('p')).toHaveText(/^2 of/);
            await expectScale(page, 1);

            await zoomIn.click();
            await expectScale(page, 2);
            await page.keyboard.press('Escape');
            await expect(dialog).toBeHidden();
            await page.locator('.gallery-zoom').click();
            await expectScale(page, 1);
        });
    });
}

test.describe('lightbox pinch', () => {
    test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

    test('a two-finger pinch magnifies the image without moving the page', async ({ page, browserName }) => {
        test.skip(browserName !== 'chromium', 'the touch gesture is sent over CDP');
        await openLightbox(page);
        const box = (await settledViewportBox(page))!;
        const cx = box.x + box.width / 2;
        const cy = box.y + box.height / 2;
        const cdp = await page.context().newCDPSession(page);
        const touch = (type: string, spread: number) => cdp.send('Input.dispatchTouchEvent', {
            type,
            touchPoints: type === 'touchEnd' ? [] : [
                { x: cx - spread, y: cy, id: 1 },
                { x: cx + spread, y: cy, id: 2 },
            ],
        });
        await touch('touchStart', 20);
        for (let spread = 30; spread <= 80; spread += 10) {
            await touch('touchMove', spread);
        }
        await touch('touchEnd', 0);
        await expectScale(page, 4);
        expect(await settledViewportBox(page)).toEqual(box);
        expect(await page.evaluate(() => window.visualViewport?.scale ?? 1)).toBe(1);
    });
});

test.describe('lightbox zoom with reduced motion', () => {
    test.use({ viewport: { width: 1440, height: 900 } });
    test.skip(STACKED, 'stacked layouts have no zoom button, a slide opens the lightbox');

    test('zooms at once, without a transition', async ({ page }) => {
        await page.emulateMedia({ reducedMotion: 'reduce' });
        const dialog = await openLightbox(page);
        const media = dialog.locator('.lightbox-stage img');
        expect(await media.evaluate((el) => parseFloat(getComputedStyle(el).transitionDuration))).toBe(0);
        await dialog.getByRole('button', { name: 'Zoom in' }).click();
        expect(await media.evaluate((el) => new DOMMatrix(getComputedStyle(el).transform).a)).toBe(2);
    });
});

test.describe('swipe', () => {
    test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

    test('a horizontal touch swipe on the image moves to the next one', async ({ page, browserName }) => {
        test.skip(browserName !== 'chromium', 'the touch gesture is synthesised over CDP');
        await openGallery(page);
        const box = (await page.locator('.gallery-frame').boundingBox())!;
        const cdp = await page.context().newCDPSession(page);
        await cdp.send('Input.synthesizeScrollGesture', {
            x: Math.round(box.x + box.width * 0.6),
            y: Math.round(box.y + box.height * 0.3),
            xDistance: -Math.round(box.width * 0.6),
            yDistance: 0,
            gestureSourceType: 'touch',
            speed: 1200,
        });
        await expect(page.locator('.gallery-thumbs .gallery-thumb').nth(1)).toHaveAttribute('data-active');
        await expectSlideInView(page, 1);
    });
});

test.describe('screen reader semantics', () => {
    test.use({ viewport: { width: 1440, height: 900 } });
    test.skip(STACKED, 'stacked layouts show every slide, none is inert');

    test('slides are labelled, off-screen ones inert, and a change is announced', async ({ page }) => {
        await openGallery(page);
        const gallery = page.locator('.gallery');
        await expect(gallery).toHaveAttribute('role', 'region');
        await expect(gallery).toHaveAttribute('aria-roledescription', 'carousel');

        const slides = page.locator('.gallery-track > .gallery-slide:visible');
        const count = await slides.count();
        expect(count).toBeGreaterThanOrEqual(MIN_THUMBS);
        await expect(slides.nth(1)).toHaveAttribute('aria-label', `Image 2 of ${count}`);
        for (const alt of await slides.locator('img').evaluateAll((imgs) => imgs.map((img) => img.getAttribute('alt')))) {
            expect(alt).toBeTruthy();
        }

        const thumbs = page.locator('.gallery-thumbs .gallery-thumb');
        const live = page.locator('.gallery > p[aria-live="polite"]');
        await expect(thumbs.nth(0)).toHaveAttribute('aria-current', 'true');
        await expect(thumbs.nth(1)).not.toHaveAttribute('aria-current', /.*/);
        await expect(slides.nth(0)).not.toHaveAttribute('inert', /.*/);
        await expect(slides.nth(1)).toHaveAttribute('inert', /.*/);
        await expect(live).toHaveText('');

        await page.locator('.gallery-frame .gallery-nav--next').click();
        await expect(thumbs.nth(1)).toHaveAttribute('aria-current', 'true');
        await expect(thumbs.nth(0)).not.toHaveAttribute('aria-current', /.*/);
        await expect(slides.nth(0)).toHaveAttribute('inert', /.*/);
        await expect(slides.nth(1)).not.toHaveAttribute('inert', /.*/);
        await expect(live).toHaveText(`Image 2 of ${count}`);
        expect((await readStorefrontState(page)).scriptCsp).toEqual([]);
    });

    test('without JavaScript no slide is inert', async ({ browser }) => {
        const context = await browser.newContext({ javaScriptEnabled: false });
        const page = await context.newPage();
        await page.goto(PATH);
        const slides = page.locator('.gallery-track > .gallery-slide');
        expect(await slides.count()).toBeGreaterThanOrEqual(MIN_THUMBS);
        await expect(page.locator('.gallery-track > .gallery-slide[inert]')).toHaveCount(0);
        await context.close();
    });
});

/**
 * Expects the pager to show the given item: the current dot, or the "N of M"
 * counter once there are too many items for dots.
 *
 * @param page the page holding the gallery
 * @param index the item expected to be current
 * @param count the number of items shown
 */
async function expectPagerAt(page: Page, index: number, count: number): Promise<void> {
    const pager = page.locator('.gallery-pager');
    if (count > 8) {
        await expect(pager.locator('.gallery-counter')).toBeVisible();
        await expect(pager.locator('.gallery-counter')).toHaveText(`${index + 1} of ${count}`);
        await expect(pager.locator('.gallery-pager > ul')).toBeHidden();
        return;
    }
    const dots = pager.locator('.gallery-pager button:visible');
    await expect(dots).toHaveCount(count);
    await expect(dots.nth(index)).toHaveAttribute('aria-current', 'true');
    await expect(pager.locator('.gallery-pager button[aria-current]:visible')).toHaveCount(1);
}

test.describe('slider layout', () => {
    test.skip(LAYOUT !== 'slider', 'STOREFRONT_GALLERY_LAYOUT is not slider');

    test.describe('at 1440px', () => {
        test.use({ viewport: { width: 1440, height: 900 } });

        test('shows the full width stage with a pager under it and no thumbnails', async ({ page }) => {
            await openGallery(page);
            const gallery = page.locator('.gallery');
            await expect(gallery).toHaveClass(/(^|\s)gallery--slider(\s|$)/);
            await expect(page.locator('.c-pdp')).toHaveClass(/(^|\s)c-pdp--gallery-slider(\s|$)/);
            await expect(page.locator('.gallery-thumbs')).toBeHidden();

            const media = (await page.locator('.c-pdp > div:first-of-type').boundingBox())!;
            const info = (await page.locator('.c-pdp > div:last-of-type').boundingBox())!;
            expect(info.x, 'the page is two columns').toBeGreaterThan(media.x + media.width - 1);

            const galleryBox = (await gallery.boundingBox())!;
            const frame = (await page.locator('.gallery-frame').boundingBox())!;
            const pager = (await page.locator('.gallery-pager').boundingBox())!;
            expect(Math.abs(frame.width - galleryBox.width)).toBeLessThanOrEqual(1);
            expect(pager.y).toBeGreaterThanOrEqual(frame.y + frame.height);
            await expect(page.locator('.gallery-frame .gallery-nav--next')).toHaveCSS('opacity', '1');
        });

        test('arrow keys and prev/next move the pager, and the lightbox opens on the current slide', async ({ page }) => {
            await openGallery(page);
            const count = await page.locator('.gallery-track > .gallery-slide:visible').count();
            expect(count).toBeGreaterThanOrEqual(MIN_THUMBS);
            await expectPagerAt(page, 0, count);

            await page.locator('.gallery-track').focus();
            await page.keyboard.press('ArrowRight');
            await expectPagerAt(page, 1, count);
            await page.keyboard.press('ArrowRight');
            await expectPagerAt(page, 2, count);
            await expectSlideInView(page, 2);
            await page.locator('.gallery-frame .gallery-nav--prev').click();
            await expectPagerAt(page, 1, count);
            await expectSlideInView(page, 1);

            await page.locator('.gallery-zoom').click();
            const dialog = page.locator('dialog.lightbox');
            await expect(dialog).toBeVisible();
            await expect(dialog.locator('p')).toHaveText(`2 of ${count}`);
            expect((await readStorefrontState(page)).scriptCsp).toEqual([]);
        });

        test('the dots are one tab stop, and arrow keys move focus and the slide', async ({ page }) => {
            await openGallery(page);
            const count = await page.locator('.gallery-track > .gallery-slide:visible').count();
            test.skip(count > 8, 'past eight items the pager is a counter');
            const dots = page.locator('.gallery-pager button:visible');
            await expect(page.locator('.gallery-pager button[tabindex="0"]:visible')).toHaveCount(1);
            await dots.first().focus();
            await page.keyboard.press('ArrowRight');
            await expect(dots.nth(1)).toBeFocused();
            await expect(dots.nth(1)).toHaveAttribute('tabindex', '0');
            await expectSlideInView(page, 1);
            await dots.nth(3).click();
            await expectPagerAt(page, 3, count);
            await expectSlideInView(page, 3);
        });

        test('a variant image set starts at its first slide and the pager follows it', async ({ page }) => {
            await openGallery(page);
            const count = await page.locator('.gallery-track > .gallery-slide:visible').count();
            await page.locator('.gallery-frame .gallery-nav--next').click();
            await page.locator('.gallery-frame .gallery-nav--next').click();
            await expectPagerAt(page, 2, count);

            await page.evaluate(() => {
                const island = document.querySelector('.gallery > script[type="application/json"]');
                const images = JSON.parse(island?.textContent || '[]').slice(0, 3).reverse();
                window.dispatchEvent(new CustomEvent('nft-variant-images', { detail: { images } }));
            });
            await expectPagerAt(page, 0, 3);
            await expectSlideInView(page, 0);

            await page.evaluate(() => window.dispatchEvent(new CustomEvent('nft-variant-images-reset')));
            await expectPagerAt(page, 0, count);
        });
    });

    test.describe('at 390px', () => {
        test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

        test('a touch swipe moves to the next slide and the pager follows', async ({ page, browserName }) => {
            test.skip(browserName !== 'chromium', 'the touch gesture is synthesised over CDP');
            await openGallery(page);
            const count = await page.locator('.gallery-track > .gallery-slide:visible').count();
            await expect(page.locator('.gallery-thumbs')).toBeHidden();
            const box = (await page.locator('.gallery-frame').boundingBox())!;
            const cdp = await page.context().newCDPSession(page);
            await cdp.send('Input.synthesizeScrollGesture', {
                x: Math.round(box.x + box.width * 0.6),
                y: Math.round(box.y + box.height * 0.3),
                xDistance: -Math.round(box.width * 0.6),
                yDistance: 0,
                gestureSourceType: 'touch',
                speed: 1200,
            });
            await expectSlideInView(page, 1);
            await expectPagerAt(page, 1, count);
        });
    });

    test('without JavaScript neither the pager nor the thumbnails are shown', async ({ browser }) => {
        const context = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 1440, height: 900 } });
        const page = await context.newPage();
        await page.goto(PATH);
        await expect(page.locator('.gallery-pager')).toBeHidden();
        await expect(page.locator('.gallery-thumbs')).toBeHidden();
        await context.close();
    });
});
