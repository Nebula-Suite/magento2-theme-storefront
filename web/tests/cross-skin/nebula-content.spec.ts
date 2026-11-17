import { test, expect } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { baseUrl, magentoRoot, restoreSkin, setSkin, snapshotSkin, storeCodeFor, type SkinSnapshot } from "../magento";

/**
 * Nebula content on the storefront, in both colour schemes.
 *
 * `nft-pro` exists because Nebula's components are Tailwind-utility-driven by design:
 * a grid emits its marker class alongside raw Tailwind grid utilities, and the marker
 * itself carries no layout at all. Nebula ships no frontend CSS and the theme does not
 * scan Nebula's templates, so without Pro that markup has no layout. This suite renders
 * every registered component and asserts it is styled, that its settings do something,
 * and that its text stays readable in dark mode.
 *
 * It complements rather than duplicates the CMS side. The Nebula suite asserts the
 * render endpoint returns 200 for every component with an empty data bag; it cannot see
 * appearance. This one can.
 *
 * Empty data bags are deliberate, not lazy. Component defaults are applied by the
 * Nebula EDITOR, not the renderer, so seeded content, imports and integrations all
 * arrive without them.
 *
 * Store-gated: it seeds through Magento and sets the skin via `bin/magento`, so without
 * a store, a CLI, or Nebula installed it skips rather than fails.
 */

/** Named rather than `""`, so the run does not depend on which manifest is flagged default. */
const SKIN = "default";

/** Contrast floor for body text. WCAG 2.2 AA. */
const AA_NORMAL = 4.5;

const root = magentoRoot();

/**
 * Allowlist entries the gates found nothing to excuse. Collected rather than asserted where
 * they are found, and checked once at the end of the group.
 *
 * The suite is serial, and a failing test in a serial group skips every test after it, so a
 * stale allowlist row (pure housekeeping) would hide every real assertion behind it.
 * Bookkeeping reports at the end, where it can only ever cost itself.
 */
const staleAllowlistEntries: string[] = [];

/** How many distinct `nebula-*` class signatures the page renders. */
async function signatureCount(page: import("@playwright/test").Page): Promise<number> {
  return page.evaluate(() => {
    const seen = new Set<string>();
    for (const el of document.querySelectorAll('[class*="nebula-"]')) {
      const classes = [...el.classList].sort();
      if (classes.some((c) => c.startsWith("nebula-"))) seen.add(classes.join(" "));
    }
    return seen.size;
  });
}

/**
 * Seed every registered component onto a CMS page.
 *
 * @param {string} magento Magento root.
 * @returns {string | null} The page's storefront path, or null when Nebula is not installed.
 */
function seed(magento: string): string | null {
  const script = fileURLToPath(new URL("../../../dev/seed-nebula-components.php", import.meta.url));
  try {
    return execFileSync("php", [script, magento, storeCodeFor(magento, baseUrl())], { encoding: "utf8" }).trim();
  } catch (error) {
    // Exit 3 is "Nebula absent"; anything else is a broken seed and must not read as a skip.
    if (error instanceof Error && "status" in error && error.status === 3) return null;
    throw error;
  }
}

function relativeLuminance(rgb: [number, number, number]): number {
  const [r, g, b] = rgb.map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: [number, number, number], b: [number, number, number]): number {
  const la = relativeLuminance(a);
  const lb = relativeLuminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

function parseRgb(value: string): [number, number, number] | null {
  const m = value.match(/rgba?\(([^)]+)\)/);
  if (!m) return null;
  const parts = m[1].split(",").map((p) => parseFloat(p.trim()));
  if (parts.length < 3 || parts.some(Number.isNaN)) return null;
  // Fully transparent text has no contrast of its own; it inherits what is behind it.
  if (parts.length > 3 && parts[3] === 0) return null;
  return [parts[0], parts[1], parts[2]];
}

test.describe("nebula content", () => {
  test.skip(
    root === null,
    "No Magento CLI found — set MAGENTO_ROOT, or run this from inside the dev install.",
  );

  test.describe.configure({ mode: "serial" });

  let path: string | null = null;
  let original: SkinSnapshot = [];

  test("seed every component on the default skin", async ({ browser }) => {
    path = seed(root!);
    test.skip(path === null, "Nebula is not installed in this environment.");

    original = snapshotSkin(root!);
    setSkin(root!, SKIN);
    const page = await browser.newPage({ ignoreHTTPSErrors: true });
    await page.goto(path!, { waitUntil: "networkidle" });

    expect(
      await signatureCount(page),
      "no Nebula components rendered — the fixture page did not seed",
    ).toBeGreaterThan(5);
    await page.close();
  });

  /**
   * Every `nebula-*` class the markup emits is defined by some stylesheet that is loaded.
   *
   * This is the storefront half of the admin's `check_css_classes.py`, and it deliberately does
   * NOT work the same way. That gate reads literal `class="..."` attributes in templates, which
   * its own knowledge doc records as a floor rather than a ceiling: it cannot see a class built
   * inside a PHP string or bound through Alpine's `:class`, and the two together were roughly
   * half the real total. Widening it to `view/frontend` was also ruled out on 2026-08-12, because
   * these classes are deliberately defined in ANOTHER repository — this one — so the admin gate
   * would go permanently red against a correct arrangement.
   *
   * Reading the rendered DOM removes both problems at once. Whatever the class came from, it is
   * on an element by the time this runs, and whichever stylesheet defines it is in
   * `document.styleSheets` by the time this runs. There is nothing left to approximate.
   *
   * That is the failure this is for: `nft-pro` exists precisely because Nebula's components emit
   * semantic markers that carry no layout of their own.
   */
  test("every nebula class the markup emits is styled by something that is loaded", async ({
    browser,
  }) => {
    /*
     * Markers that are deliberately unstyled. Each needs a reason, because "unstyled" and
     * "deliberately unstyled" look identical from here and only one of them is a defect.
     *
     * The rule they all share is the one module.css already states for `.nebula-variable`:
     * a marker must never contradict a utility the component also emits. Where the component
     * already emits the utility, the marker stays a hook.
     */
    const DELIBERATELY_UNSTYLED = new Map([
      [
        "nebula-variable",
        "carries inline-block in its placeholder state; module.css says why at length",
      ],
      [
        "nebula-banner-shade",
        "overlay hook; the template emits absolute inset-0 and the shade colour as utilities",
      ],
      [
        "nebula-disclosure-body",
        "marker only; the panel is spaced by the px-4 and py-3 utilities beside it (nebula-vocabulary-acknowledged.txt)",
      ],
      [
        "nebula-disclosure-list",
        "marker only; the list is drawn by the divide-y, rounded and border utilities beside it (nebula-vocabulary-acknowledged.txt)",
      ],
      [
        "nebula-root-container",
        "ContentRenderer wraps root nodes with it; the width and gutters are the max-w-7xl mx-auto px-* utilities beside it",
      ],
    ]);
    test.skip(path === null, "Nebula is not installed in this environment.");

    const page = await browser.newPage({ ignoreHTTPSErrors: true });
    await page.goto(path!, { waitUntil: "networkidle" });

    const unstyled = await page.evaluate(() => {
      const used = new Set<string>();
      for (const el of Array.from(document.querySelectorAll('[class*="nebula-"]'))) {
        for (const cls of Array.from(el.classList)) {
          if (cls.startsWith("nebula-")) used.add(cls);
        }
      }

      // Every selector in every stylesheet the page actually loaded. A cross-origin sheet throws
      // on `cssRules`; skipping it is right — nothing here is served from another origin, and a
      // sheet that cannot be read cannot be claimed as coverage either.
      const selectors: string[] = [];
      for (const sheet of Array.from(document.styleSheets)) {
        try {
          for (const rule of Array.from(sheet.cssRules)) collect(rule, selectors);
        } catch {
          /* cross-origin */
        }
      }

      function collect(rule: CSSRule, out: string[]): void {
        if ((rule as CSSStyleRule).selectorText) out.push((rule as CSSStyleRule).selectorText);
        // @media, @supports and friends hold the rules that matter at other breakpoints.
        const nested = (rule as CSSGroupingRule).cssRules;
        if (nested) for (const r of Array.from(nested)) collect(r, out);
      }

      const haystack = selectors.join(" ");

      return Array.from(used)
        .filter((cls) => !haystack.includes("." + cls))
        .sort();
    });

    // An allowlist entry that no longer matches anything is removed, not kept "just in case": a
    // marker that has since been styled, or has stopped being emitted, should not go on excusing
    // a class nobody renders. Same rule as the CLEAN sets in the admin's detectors. Collected
    // here and asserted at the end of the group, so housekeeping cannot skip the gates below it.
    staleAllowlistEntries.push(
      ...Array.from(DELIBERATELY_UNSTYLED.keys())
        .filter((c) => !unstyled.includes(c))
        .map((c) => `DELIBERATELY_UNSTYLED: ${c}`),
    );

    const unexpected = unstyled.filter((c) => !DELIBERATELY_UNSTYLED.has(c));

    expect(
      unexpected,
      `These nebula-* classes are on the page and no loaded stylesheet defines them.\n` +
        `A component whose ROOT class is here has no layout at all; a modifier means a setting\n` +
        `the author can choose that changes nothing on the storefront.\n` +
        `If one is a deliberate hook, add it to DELIBERATELY_UNSTYLED with the reason.\n\n  ` +
        unexpected.join("\n  "),
    ).toEqual([]);

    await page.close();
  });

  /**
   * The same question, asked of the WHOLE emitted vocabulary rather than the markers.
   *
   * The test above only looks at `nebula-*` classes, and that is not where most of the layout
   * lives. `columns.phtml` emits `nebula-columns` as a bare hook and puts the entire grid in
   * `grid grid-cols-1 md:grid-cols-[1fr_2fr]`; `row.json` offers a "Full bleed" setting whose
   * whole implementation is the class `full-bleed`. None of those carry the `nebula-` prefix, so
   * a marker-only gate reports a clean page while the setting does nothing.
   *
   * Scope is every element inside the Nebula subtree, because that is exactly the scope
   * `module.css` writes its utility fallbacks at (`[class*="nebula-"] .gap-4`).
   *
   * It UNESCAPES the selector text before looking. Tailwind's own class names contain
   * characters CSS reserves, so `md:grid-cols-[1fr_2fr]` is written
   * `.md\:grid-cols-\[1fr_2fr\]` in the sheet. A literal substring search finds neither that
   * nor `.hover\:bg-blue-700:hover`, and would report every responsive and every hover utility
   * as missing.
   */
  test(`every class the nebula subtree emits is styled (${SKIN} skin)`, async ({ browser }) => {
    test.skip(path === null, "Nebula is not installed in this environment.");

    /*
     * Classes that are on the page, are defined nowhere, and are meant to be. Same rule as
     * DELIBERATELY_UNSTYLED above: each needs a reason, because "unstyled" and "deliberately
     * unstyled" are indistinguishable from here.
     */
    const NO_STYLE_NEEDED = new Map([
      [
        "nebula-variable",
        "carries inline-block in its placeholder state; module.css says why at length",
      ],
      [
        "nebula-banner-shade",
        "overlay hook; the template emits absolute inset-0 and the shade colour as utilities",
      ],
      [
        "py-0",
        "the row's 'None' vertical padding; zero is the initial value and no rule pads a row on its own",
      ],
      [
        "nebula-disclosure-body",
        "marker only; the panel is spaced by the px-4 and py-3 utilities beside it (nebula-vocabulary-acknowledged.txt)",
      ],
      [
        "nebula-disclosure-list",
        "marker only; the list is drawn by the divide-y, rounded and border utilities beside it (nebula-vocabulary-acknowledged.txt)",
      ],
      [
        "nebula-root-container",
        "ContentRenderer wraps root nodes with it; the width and gutters are the max-w-7xl mx-auto px-* utilities beside it",
      ],
    ]);

    /*
     * Tailwind ARBITRARY CHILD VARIANTS. `[&>*]:shrink-0` compiles to `.selector > * { ... }`,
     * so the rule it asks for lands on the children of the element carrying the class — and
     * `module.css` writes exactly that rule, keyed to the root instead
     * (`.nebula-slider-track > *`). The effect is present; the class name is not. The bento
     * variants on the grid are compiled under their own escaped names, so they need no entry.
     *
     * Each entry names the rule that stands in for it, so "covered elsewhere" stays checkable
     * rather than being a promise. If one of those rules is deleted, its entry here is a lie —
     * which is why the substitute is named and not merely asserted.
     */
    const COVERED_ON_THE_ROOT = new Map([
      ["[&>*]:shrink-0", ".nebula-slider-track > * { flex: 0 0 auto }"],
      ["[&>*]:snap-start", ".nebula-slider-track > * { scroll-snap-align: start }"],
    ]);

    const page = await browser.newPage({ ignoreHTTPSErrors: true });
    await page.goto(path!, { waitUntil: "networkidle" });

    const unstyled = await page.evaluate(() => {
      const used = new Set<string>();
      /*
       * `cms-block` and `widget` render another module's HTML through the CMS page filter, and
       * a merchant's own markup is not Nebula's vocabulary — the seeded footer block brought
       * `footer`, `links` and `nav` with it. Whether those are styled is a question about the
       * theme and the merchant's CSS, not about whether Nebula's components have layout, so
       * the walk stops at that boundary. The wrapper itself still counts.
       */
      const foreign = (el: Element): boolean =>
        el.closest(".nebula-cms-block, .nebula-widget") !== null &&
        !el.classList.contains("nebula-cms-block") &&
        !el.classList.contains("nebula-widget");

      for (const scope of Array.from(document.querySelectorAll('[class*="nebula-"]'))) {
        for (const el of [scope, ...Array.from(scope.querySelectorAll("*"))]) {
          if (foreign(el)) continue;
          for (const cls of Array.from(el.classList)) used.add(cls);
        }
      }

      const selectors: string[] = [];
      for (const sheet of Array.from(document.styleSheets)) {
        try {
          for (const rule of Array.from(sheet.cssRules)) collect(rule, selectors);
        } catch {
          /* cross-origin */
        }
      }

      function collect(rule: CSSRule, out: string[]): void {
        if ((rule as CSSStyleRule).selectorText) out.push((rule as CSSStyleRule).selectorText);
        const nested = (rule as CSSGroupingRule).cssRules;
        if (nested) for (const r of Array.from(nested)) collect(r, out);
      }

      // `.md\:grid-cols-\[1fr_2fr\]` is the same class as `md:grid-cols-[1fr_2fr]`.
      const haystack = selectors.join(" ").replace(/\\(.)/g, "$1");

      return Array.from(used)
        .filter((cls) => !haystack.includes("." + cls))
        .sort();
    });

    const allowed = new Map([...NO_STYLE_NEEDED, ...COVERED_ON_THE_ROOT]);
    staleAllowlistEntries.push(
      ...Array.from(allowed.keys())
        .filter((c) => !unstyled.includes(c))
        .map((c) => `${SKIN} skin, allowlisted as needing no style: ${c}`),
    );

    const unexpected = unstyled.filter((c) => !allowed.has(c));
    expect(
      unexpected,
      `On the ${SKIN} skin these classes are on an element inside the Nebula subtree and no\n` +
        `loaded stylesheet defines them. Each one is a setting an author can choose that\n` +
        `changes nothing, or layout that is simply absent.\n\n  ` +
        unexpected.join("\n  "),
    ).toEqual([]);

    await page.close();
  });

  /**
   * A setting whose whole implementation is one class has to CHANGE something.
   *
   * Equality is the wrong question for a setting; distinctness is the right one. Four banner
   * heights that all compute to `0px` agree with each other perfectly.
   *
   * `nebula-banner-h-*` is the only such vocabulary left. `row`'s "Full bleed" and "Full
   * width" appearances look like the same shape and are not: `row.phtml` maps the option
   * VALUE to Tailwind utilities (`w-full`, `w-full px-4`, `container mx-auto px-4`) and never
   * emits the value as a class, so there is nothing here to measure. module.css used
   * to define `.full-bleed` and `.full-width`; both were dead and are gone.
   */
  test(`the banner height settings each do something (${SKIN} skin)`, async ({ browser }) => {
    test.skip(path === null, "Nebula is not installed in this environment.");

    const page = await browser.newPage({ ignoreHTTPSErrors: true });
    await page.goto(path!, { waitUntil: "networkidle" });

    const heights = await page.evaluate(() =>
      ["sm", "md", "lg"].map((size) => {
        const el = document.querySelector(`.nebula-banner-h-${size}`);
        return {
          size,
          present: el !== null,
          minHeight: el ? parseFloat(getComputedStyle(el).minBlockSize) : Number.NaN,
        };
      }),
    );

    const missing = heights.filter((h) => !h.present).map((h) => h.size);
    expect(
      missing,
      `The seed did not render a banner at ${missing.join(", ")}, so this proves nothing.`,
    ).toEqual([]);

    const zero = heights.filter((h) => !(h.minHeight > 0)).map((h) => h.size);
    expect(
      zero,
      `On the ${SKIN} skin these banner heights compute to no height at all: ${zero.join(", ")}`,
    ).toEqual([]);

    const values = heights.map((h) => h.minHeight);
    expect(
      new Set(values).size,
      `On the ${SKIN} skin the banner heights are not distinct heights: ` +
        heights.map((h) => `${h.size}=${h.minHeight}px`).join(", "),
    ).toBe(values.length);

    expect(
      values,
      `Banner heights should increase with the option: ${values.join(" < ")}`,
    ).toEqual([...values].sort((a, b) => a - b));

    await page.close();
  });

  /**
   * Dark mode is where Nebula content breaks without anyone noticing, because Nebula
   * hardcodes Tailwind greys and Tailwind's greys are fixed values, while every theme
   * token is already `light-dark()`. Measured on 2026-08-13 before the fix: a testimonial
   * quote at 1.86:1 against the dark background, which is effectively invisible, and
   * every light-mode check passed.
   */
  test(`nebula text meets AA in dark mode (${SKIN} skin)`, async ({ browser }) => {
    test.skip(path === null, "Nebula is not installed in this environment.");

    const page = await browser.newPage({ ignoreHTTPSErrors: true, colorScheme: "dark" });
    await page.goto(path!, { waitUntil: "networkidle" });
    await page.evaluate(() => document.documentElement.classList.add("dark"));
    // Fylgja's form base animates colour; sampling immediately reads it mid-fade.
    await page.waitForTimeout(400);

    const readings = await page.evaluate(() => {
      const out: { selector: string; color: string; bg: string; text: string }[] = [];
      const pageBg = getComputedStyle(document.body).backgroundColor;
      // A button or a tinted band paints its own fill; text is read against that, not the page.
      const backdrop = (el: Element): string => {
        for (let at: Element | null = el; at && at !== document.body; at = at.parentElement) {
          const bg = getComputedStyle(at).backgroundColor;
          if (bg !== "transparent" && !/rgba\([^)]*,\s*0\)$/.test(bg)) return bg;
        }
        return pageBg;
      };
      for (const el of document.querySelectorAll('[class*="nebula-"]')) {
        const text = (el.textContent ?? "").trim();
        if (!text || el.children.length > 0) continue; // leaf text nodes only
        const marker = [...el.classList].find((c) => c.startsWith("nebula-")) ?? "nebula-?";
        out.push({
          selector: marker,
          color: getComputedStyle(el).color,
          bg: backdrop(el),
          text: text.slice(0, 24),
        });
      }
      return out;
    });

    /*
     * A contrast check with nothing to read passes. The seed renders 23 component types and
     * this walk finds 44 leaf text nodes on both skins today, so a floor of 20 catches a seed
     * or a selector that has stopped finding text without pinning the exact number.
     */
    expect(
      readings.length,
      `Only ${readings.length} leaf text nodes inside the Nebula subtree on the ${SKIN} skin. ` +
        `A contrast gate with nothing to measure reports no failures.`,
    ).toBeGreaterThan(20);

    const failures: string[] = [];
    for (const r of readings) {
      const fg = parseRgb(r.color);
      const bg = parseRgb(r.bg);
      if (!fg || !bg) continue;
      const ratio = contrast(fg, bg);
      if (ratio < AA_NORMAL) {
        failures.push(
          `${r.selector} ("${r.text}") ${r.color} on ${r.bg} = ${ratio.toFixed(2)}:1, needs ${AA_NORMAL}`,
        );
      }
    }

    expect(failures, `Nebula text below AA in dark mode:\n${failures.join("\n")}`).toEqual([]);
    await page.close();
  });

  /**
   * Last on purpose. It asserts the allowlists earn their keep, and a failure here skips nothing,
   * because there is nothing after it. An entry that no longer matches anything is removed, not
   * kept "just in case": a class that has since been styled, or has stopped being emitted, should
   * not go on excusing a class nobody renders.
   */
  test("no allowlist entry has gone stale", async () => {
    test.skip(path === null, "Nebula is not installed in this environment.");

    expect(
      staleAllowlistEntries,
      `These entries excuse a class that is no longer reported as unstyled.\n` +
        `Either it is styled now, or nothing emits it. Remove it from its list.\n\n  ` +
        staleAllowlistEntries.join("\n  "),
    ).toEqual([]);
  });

  test.afterAll(() => {
    if (root && original.length) restoreSkin(root, original);
  });
});
