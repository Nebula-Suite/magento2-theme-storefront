#!/usr/bin/env node
/**
 * generated-sources — assert the committed template-class safelist still matches the templates.
 *
 * `web/css/generated/tailwind-scanned.txt` is produced by
 * `bin/magento nebula:storefront-tailwind:sources`. Nothing regenerated it during a build, and nothing
 * checked it, so a green build could be produced from a stale safelist: a class added to a template
 * and never harvested simply does not compile, and the symptom is an unstyled element that looks
 * like a class somebody forgot to write.
 *
 * **Why this hashes files instead of re-running the scan.** Regenerating needs a booted Magento,
 * and the build that consumes the file runs in CI with Node and nothing else, so a check that had
 * to re-run the generator could never run where it matters. Re-implementing the class extractor in
 * JavaScript would put the same grammar in two places, which is precisely the defect T-19 records
 * for `TemplateClassScanner` and `skin-parity.mjs`. So the generator records a digest of the files
 * it read, and this recomputes that digest. There is only one implementation of SHA-256.
 *
 * The digest covers the theme's own `<Vendor_Module>/templates` trees. When companion modules
 * outside the theme also contributed, the generator says so in `inputs-scope` and this reports and
 * passes rather than failing on inputs it cannot see.
 *
 * Usage:  node tools/generated-sources.mjs [--verbose]
 * Runs as part of `npm run build` in web/.
 */

import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const TOOLS = dirname(fileURLToPath(import.meta.url));
const THEME = join(TOOLS, '..');
const SAFELIST = join(THEME, 'web/css/generated/tailwind-scanned.txt');
const REGENERATE = 'bin/magento nebula:storefront-tailwind:sources --scanned-only';
const REGENERATE_HERE = 'In the Nebula-Suite/frontend repo: `php dev/regen-safelist.php`, and do not commit it (main regenerates it after each merge).';

const verbose = process.argv.includes('--verbose');

/** The extensions the scanner reads under a templates root: markup, and the variant manifests. */
const SCANNED = ['.phtml', '.json'];

/** Under a layout dir the scanner reads layout XML only (issue #59). */
const SCANNED_LAYOUT = ['.xml'];

/**
 * Every file under a directory that the scan would read.
 *
 * @param {string} dir absolute path
 * @param {string[]} extensions which files count in this directory
 * @returns {string[]} absolute paths, unordered
 */
function filesUnder(dir, extensions = SCANNED) {
    /** @type {string[]} */
    const found = [];

    for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const path = join(dir, entry.name);

        if (entry.isDirectory()) {
            found.push(...filesUnder(path, extensions));
        } else if (extensions.some((extension) => entry.name.endsWith(extension))) {
            found.push(path);
        }
    }

    return found;
}

/**
 * The theme's own template roots: `<Vendor_Module>/templates` for every module directory.
 *
 * @returns {string[]} absolute paths
 */
function themeTemplateRoots() {
    return readdirSync(THEME, { withFileTypes: true })
        .filter((entry) => entry.isDirectory())
        .map((entry) => join(THEME, entry.name, 'templates'))
        .filter((path) => existsSync(path))
        .sort();
}

/**
 * The digest the generator writes: theme-relative path and content hash per file, sorted.
 *
 * @param {string[]} roots
 * @returns {string} hex sha256
 */
function fingerprint(roots) {
    /** @type {Map<string, string>} */
    const entries = new Map();

    /** @param {string} path */
    const record = (path) => {
        const key = relative(THEME, path);
        entries.set(key, `${key}\0${createHash('sha256').update(readFileSync(path)).digest('hex')}`);
    };

    for (const root of roots) {
        filesUnder(root).forEach(record);
        // The scanner derives the layout carrier dir from each templates root
        // (TemplateClassScanner::layoutFiles), so this enumeration must do the same
        // or the digest compares different file sets and the gate lies.
        const layout = join(dirname(root), 'layout');
        if (existsSync(layout)) filesUnder(layout, SCANNED_LAYOUT).forEach(record);
    }

    const sorted = [...entries.keys()].sort();

    return createHash('sha256').update(sorted.map((key) => entries.get(key)).join('\n')).digest('hex');
}

if (!existsSync(SAFELIST)) {
    console.error(`generated-sources: ${relative(THEME, SAFELIST)} is missing.`);
    console.error(`  Run \`${REGENERATE}\`.`);
    console.error(`  ${REGENERATE_HERE}`);
    process.exit(1);
}

const header = readFileSync(SAFELIST, 'utf8');
const recorded = header.match(/^# inputs-sha256: ([0-9a-f]{64})$/m)?.[1];
const scope = header.match(/^# inputs-scope: (\S+)$/m)?.[1];

if (!recorded) {
    console.error('generated-sources: the committed safelist records no inputs-sha256.');
    console.error(`  It predates the staleness check. Run \`${REGENERATE}\`.`);
    console.error(`  ${REGENERATE_HERE}`);
    process.exit(1);
}

const roots = themeTemplateRoots();
const actual = fingerprint(roots);

if (verbose) {
    console.log(`  roots    ${roots.length}`);
    console.log(`  recorded ${recorded}`);
    console.log(`  actual   ${actual}`);
}

if (scope !== 'theme-only') {
    console.log(
        `generated-sources: safelist was generated with sources outside the theme (${scope}), ` +
        'so its inputs cannot be verified from this checkout alone. Skipped.'
    );
} else if (actual !== recorded) {
    console.error('generated-sources: the committed template-class safelist is stale.');
    console.error('  A template changed after it was generated, so any class added since compiles');
    console.error('  nowhere and the element renders unstyled.');
    console.error(`  Run \`${REGENERATE}\`.`);
    console.error(`  ${REGENERATE_HERE}`);
    console.error(`    recorded ${recorded}`);
    console.error(`    actual   ${actual}`);
    process.exit(1);
}

console.log(`generated-sources OK — safelist matches ${roots.length} theme template root(s).`);
