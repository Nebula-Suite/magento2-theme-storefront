/**
 * Issue #58: the supported Tailwind class grammar, proven against Tailwind itself.
 *
 * The PHP `TemplateClassScanner` (magento2-nft-core) decides which template class
 * tokens reach the generated safelist, so its grammar is a claim about what Tailwind
 * can compile. This spec is the oracle for that claim: it writes a fixture template,
 * lets Tailwind's own scanner (oxide, via the CLI) extract candidates from it, and
 * asserts a rule is emitted for every form the PHP grammar promises to keep — and none
 * for the junk it deliberately lets through (over-collection is safe precisely because
 * Tailwind ignores what is not a utility, and that safety is asserted here, not assumed).
 *
 * Why the CLI and not `@tailwindcss/oxide` directly: oxide is a native Node binding and
 * a transitive dependency; the CLI (`@tailwindcss/cli`, a declared dependency) drives
 * the same scanner end to end, which is the property that matters.
 *
 * The fixture lives inline ON PURPOSE. A committed `.phtml` under the package would be
 * reached by the build's own template glob and by skin-parity's template walk, compiling
 * the junk forms into the shipped bundle — the T-04/#43 phantom-rule mechanism. Inline
 * strings in a spec are safe: `app.css` carries `@source not "../../tests/**"`.
 *
 * The PHP side of the same contract is TemplateClassScannerTest (validTokenProvider /
 * invalidTokenProvider); the two lists mirror each other.
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const WEB = join(__dirname, '../..');
const CLI = join(WEB, 'node_modules/@tailwindcss/cli/dist/index.mjs');

/**
 * Every form the scanner's grammar keeps, exercised in the carriers a Magento
 * template actually uses. Each must produce a rule in the compiled CSS.
 */
const SUPPORTED = [
    // the four forms #58 found silently dropped
    '[&>span]:mb-4',
    '[mask-type:luminance]',
    '!mt-4',
    'data-[state=open]:block',
    // the shapes that already worked, pinned so the widening cannot regress them
    'mt-4',
    'lg:grid-cols-2',
    'w-1/2',
    'bg-black/50',
    '-me-1',
    'block!',
    'min-h-[2.5rem]',
    'max-w-[calc(100vw-2rem)]',
];

/**
 * Junk the scanner may over-collect (attribute names, DOM ids, routes, form field
 * names). Tailwind must emit NO rule for any of these — that is the invariant that
 * makes over-collection safe.
 */
const JUNK = ['x-model', 'qty-tip', 'payment[method]', 'catalog/product_compare/add', '[from]'];

/** A class selector for a candidate, escaped the way Tailwind writes it. */
function selectorFor(candidate: string): string {
    return `.${candidate.replace(/[^A-Za-z0-9_-]/g, (c) => `\\${c}`)}`;
}

let css = '';
let tmp = '';

beforeAll(() => {
    const cache = join(WEB, 'node_modules/.cache');
    mkdirSync(cache, { recursive: true });
    tmp = mkdtempSync(join(cache, 'tw-grammar-'));

    const fixture = [
        `<div class="${SUPPORTED.join(' ')}">`,
        // the carriers junk arrives from: an Alpine attribute, a DOM id, a route, a field name
        '<input x-model="qty" id="qty-tip" name="payment[method]">',
        '<form action="catalog/product_compare/add"></form>',
        // a bracketed translation placeholder, the [from]/[to] shape the theme corpus carries
        "<span>[from]</span>",
        '</div>',
    ].join('\n');
    writeFileSync(join(tmp, 'fixture.phtml'), fixture);
    writeFileSync(
        join(tmp, 'input.css'),
        '@import "tailwindcss" source(none);\n@source "./fixture.phtml";\n'
    );

    execFileSync(process.execPath, [CLI, '-i', 'input.css', '-o', 'out.css'], {
        cwd: tmp,
        stdio: ['ignore', 'pipe', 'pipe'],
    });
    css = readFileSync(join(tmp, 'out.css'), 'utf8');
});

afterAll(() => {
    if (tmp) rmSync(tmp, { recursive: true, force: true });
});

describe('the supported grammar, compiled by Tailwind 4', () => {
    it.each(SUPPORTED)('emits a rule for %s', (candidate) => {
        expect(css).toContain(selectorFor(candidate));
    });
});

describe('the junk the scanner may over-collect', () => {
    it.each(JUNK)('emits no rule for %s', (candidate) => {
        expect(css).not.toContain(selectorFor(candidate));
    });
});
