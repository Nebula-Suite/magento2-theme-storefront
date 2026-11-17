import type { Page } from '@playwright/test';

import { test, expect } from './fixtures';

/**
 * Every inline `<style>` on the page must have reached the CSSOM.
 *
 * NFT ships `style-src` in ENFORCE mode admitting exactly one sha256, the theme's own
 * `[x-cloak]` rule (`magento2-nft-core/etc/csp_whitelist.xml`). Any other inline `<style>`
 * element is blocked, and blocked does not mean absent: the element parses, lands in the DOM
 * and keeps its text content. What it does not get is a stylesheet — `sheet` is `null` and not
 * one rule applies. See `okf/architecture/inline-style-elements.md`.
 *
 * WHY THIS IS A BROWSER TEST AND NOTHING ELSE CAN BE. Three of the usual checks pass on a page
 * whose styling is gone (issue #186):
 *
 *   - The build gates read bundles. A blocked `<style>` is a runtime CSP
 *     outcome and is in no bundle.
 *   - Grep and DOM counts pass. The element is in the served HTML byte for byte, so every
 *     assertion of the form "the rule is on the page" is true and answers the wrong question.
 *   - A console read is not evidence. A CSP violation is a browser log entry, not a page console
 *     API call, so automation subscribed to the console API reports a clean page.
 *
 * And the page still renders: every element is present, laid out by whatever the cascade gives
 * it without those rules, which is usually full-width block flow. It has already shipped a live
 * failure — legacy PageBuilder content renders with 0 of 16 content classes carrying any CSS,
 * which is why its multi-column rows collapse to one column.
 *
 * The only thing that sees it is asking the CSSOM.
 */
const PAGES = [
  { name: 'home', path: '/' },
  { name: 'pdp', path: '/voyage-yoga-bag.html' },
  { name: 'search', path: '/catalogsearch/result/?q=bag' },
] as const;

type StyleElement = {
  /** First line of the rule text, enough to identify which element this is. */
  excerpt: string;
  chars: number;
  /** Rule count, or `null` when the element was blocked and has no stylesheet at all. */
  rules: number | null;
};

type StyleAudit = {
  inline: StyleElement[];
  /** Rule counts of the linked stylesheets, cross-origin ones excluded. */
  linked: number[];
  /** Rule count of a `<style>` injected at runtime with no hash, `null` when blocked. */
  injected: number | null;
};

/**
 * Reads all three probes in one evaluate, because they must describe the same page state.
 *
 * The injected element is the negative control and it is not optional. Without it, a page with
 * no inline `<style>` at all and a page whose policy is not enforcing are indistinguishable,
 * and this whole file passes while measuring nothing.
 */
async function auditStyles(page: Page): Promise<StyleAudit> {
  return page.evaluate(() => {
    const ruleCount = (sheet: CSSStyleSheet | null): number | null => {
      if (!sheet) return null;
      try {
        return sheet.cssRules.length;
      } catch {
        // Cross-origin: readable neither by us nor usefully by anyone. Not a blocked element.
        return -1;
      }
    };

    const inline = Array.from(document.querySelectorAll('style')).map((element) => ({
      excerpt: (element.textContent ?? '').trim().split('\n')[0].slice(0, 80),
      chars: (element.textContent ?? '').length,
      rules: ruleCount(element.sheet),
    }));

    const linked = Array.from(document.styleSheets)
      .filter((sheet) => sheet.href)
      .map((sheet) => ruleCount(sheet))
      .filter((count): count is number => count !== null && count >= 0);

    const probe = document.createElement('style');
    // Unique text, so it can never collide with a hash the policy happens to admit.
    probe.textContent = `.nft-csp-negative-control-${Date.now()}{color:red}`;
    document.head.appendChild(probe);
    const injected = ruleCount(probe.sheet);
    probe.remove();

    return { inline, linked, injected };
  });
}

for (const { name, path } of PAGES) {
  test(`${name}: every inline <style> reached the CSSOM`, async ({ page }) => {
    await page.goto(path, { waitUntil: 'domcontentloaded' });
    const audit = await auditStyles(page);

    // Positive control first. If no stylesheet on the page reports rules, the probe itself is
    // broken and "nothing has rules" would read as a catastrophic finding rather than as a
    // broken measurement.
    expect(
      audit.linked.filter((count) => count > 0).length,
      'No linked stylesheet reports any rules, so the CSSOM probe is not working. '
        + 'Nothing below this line is evidence about inline styles.',
    ).toBeGreaterThan(0);

    // Negative control. A `<style>` with text nothing could have hashed MUST be blocked; if it
    // is not, style-src is not enforcing on this store and a blocked element cannot occur, so
    // the assertion that follows would pass on every page for the wrong reason.
    expect(
      audit.injected,
      'An unhashed <style> injected at runtime was NOT blocked, so style-src is not enforcing '
        + 'on this store. This check cannot detect a blocked <style> here, and a pass means nothing.',
    ).toBeNull();

    const blocked = audit.inline.filter((element) => element.rules === null);

    expect(
      blocked,
      'These inline <style> elements are on the page and apply nothing. Their markup is intact, '
        + 'their text is intact, and every rule in them is inert:\n'
        + blocked.map((element) => `  ${element.chars} chars: ${element.excerpt}`).join('\n')
        + '\nSee okf/architecture/inline-style-elements.md. A <style> that must ship with content '
        + 'needs a registered hash, and content with per-save selectors cannot have one.',
    ).toEqual([]);
  });
}
