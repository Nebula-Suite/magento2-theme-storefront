import { test, expect } from '@playwright/test';

type View = { base: string; marker: string };

/**
 * One entry per store view: its URL base ("/" or "/nl/") and text unique to the
 * CMS no-route page assigned to that view. Set NFT_404_VIEWS to a JSON array.
 */
const VIEWS: View[] = JSON.parse(process.env.NFT_404_VIEWS ?? '[]');

test.describe('CMS 404 page', () => {
  test.skip(VIEWS.length === 0, 'NFT_404_VIEWS not set');

  for (const view of VIEWS) {
    test(`${view.base} serves its own 404 content, noindex, on repeat`, async ({ request }) => {
      const path = `${view.base}nft-missing-${Date.now()}-${Math.random().toString(36).slice(2)}.html`;

      for (let attempt = 0; attempt < 2; attempt++) {
        const response = await request.get(path, { maxRedirects: 0 });
        expect(response.status(), `attempt ${attempt}`).toBe(404);

        const html = await response.text();
        expect(html).toContain(view.marker);
        expect(html).toMatch(/<meta name="robots" content="NOINDEX,FOLLOW"/i);
      }
    });
  }
});
