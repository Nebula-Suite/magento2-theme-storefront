#!/usr/bin/env node
/**
 * source-paths — assert every Tailwind `@source` glob in the theme's CSS resolves.
 *
 * Tailwind ignores a glob that matches nothing. It does not warn, it does not fail, and
 * the build is byte-identical to one where the glob was never written. So a `@source`
 * line is a claim about coverage that nothing has ever checked, and one of them was
 * false for months: `../../../../../../../code/Siteation/**` was seven levels up to
 * `app/design/frontend/Nebula/Nft/`, where the theme lived until it moved out into a
 * package. It scanned nothing, in every layout, and the only symptom was utilities that
 * did not compile — which reads exactly like a class the author forgot to write.
 *
 * What is checked is the STATIC PREFIX of each glob: the part before the first `*`, `?`,
 * `[` or `{`. That is the directory the glob is anchored to, and it is what stops
 * existing when a file moves. Beyond it, a pattern matching zero files today can be
 * legitimate (a generated manifest on an install with no such modules).
 *
 * Two layouts, and only one of them can be right at a time. In this repository the theme
 * is `packages/magento2-theme-frontend-nft`; in a Composer install it is
 * `vendor/nebula/magento2-theme-frontend-nft`, with `vendor/` where `packages/` was. A
 * relative glob that leaves the theme lands somewhere different in each.
 *
 * **Every glob is held to the layout the build runs in, generated ones included** (#62).
 * Until then a generated file was exempt, on the reasoning that it was "written for the
 * install layout" — which conceded that a committed generated file describes somebody
 * else's machine. It does, and twelve such lines sat in `generated/nebula-source.css`
 * scanning nothing on any layout for months. The rule that replaces the exemption is
 * simpler and it is the one the generator already satisfies: **the generator cannot emit a
 * path that did not exist where it ran**, so a generated path that does not resolve here
 * proves the file was generated somewhere else. Generate it on the install you are
 * building for, and leave it uncommitted.
 *
 * Usage:  node tools/source-paths.mjs [--verbose]
 * Runs as part of `npm run build` in web/.
 */

import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const TOOLS = dirname(fileURLToPath(import.meta.url));
const PKG = join(TOOLS, '..');
const ENTRY = join(PKG, 'web/css/app.css');

const verbose = process.argv.includes('--verbose');

/** A `@source` directive, with the file it has to resolve against. */
/** @typedef {{spec: string, declaredIn: string}} Directive */

/** Anything before one of these characters is a literal path; from there on it is a pattern. */
const GLOB_START = /[*?[{]/;

/**
 * Collect every `@source` in a CSS file and in the local files it `@import`s.
 *
 * Import following matters: half the theme's globs live in
 * `css/generated/nebula-source.css`, and their depth is relative to THAT file, so
 * reading only app.css would both miss them and mis-resolve them.
 *
 * @param {string} file absolute path to a CSS file
 * @param {Set<string>} seen files already read, so a cycle cannot hang the build
 * @returns {Directive[]}
 */
function collect(file, seen = new Set()) {
    if (seen.has(file) || !existsSync(file)) {
        return [];
    }
    seen.add(file);

    const css = readFileSync(file, 'utf8');
    /** @type {Directive[]} */
    const found = [];

    // `@source not "..."` excludes rather than includes, and an exclusion pointing at a
    // path that does not exist is the same silent no-op, so both spellings are collected.
    // `@source inline(...)` names class strings and not files, so it is not a path at all.
    for (const [, spec] of css.matchAll(/@source\s+(?:not\s+)?["']([^"']+)["']/g)) {
        if (!spec.startsWith('inline(')) {
            found.push({ spec, declaredIn: file });
        }
    }

    for (const [, spec] of css.matchAll(/@import\s+["'](\.[^"']+)["']/g)) {
        found.push(...collect(resolve(dirname(file), spec), seen));
    }

    return found;
}

/**
 * The directory a glob is anchored to, resolved against the file that declared it.
 *
 * @param {Directive} directive
 * @returns {string} absolute path
 */
function anchor({ spec, declaredIn }) {
    const match = spec.match(GLOB_START);
    const literal = match ? spec.slice(0, match.index) : spec;

    return resolve(dirname(declaredIn), literal);
}

const directives = collect(ENTRY);

if (directives.length === 0) {
    console.error(`source-paths: no @source directives found from ${relative(PKG, ENTRY)}.`);
    console.error('Either the entry moved or the directive spelling changed. Both are silent.');
    process.exit(1);
}

const unresolved = directives.filter((directive) => !existsSync(anchor(directive)));

if (verbose) {
    for (const directive of directives) {
        const ok = existsSync(anchor(directive)) ? 'ok  ' : 'MISS';
        console.log(`  ${ok} ${directive.spec}  (${relative(PKG, directive.declaredIn)})`);
    }
}

for (const directive of unresolved) {
    console.error(`source-paths: @source "${directive.spec}" resolves to nothing.`);
    console.error(`  declared in ${relative(PKG, directive.declaredIn)}`);
    console.error(`  looked for  ${anchor(directive)}`);
}

if (unresolved.length > 0) {
    console.error(
        'A generated file listed above was generated somewhere else: the generator only emits ' +
        'paths it found, so regenerate it here with `bin/magento nebula:nft-tailwind:sources` ' +
        'and do not commit the result.'
    );
    process.exit(1);
}

console.log(`source-paths OK — ${directives.length} @source path(s) checked and resolving.`);
