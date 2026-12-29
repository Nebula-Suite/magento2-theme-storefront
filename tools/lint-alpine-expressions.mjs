#!/usr/bin/env node
/**
 * Reject multi-statement Alpine expressions in templates (issue #65 / T-26).
 *
 * The theme runs Alpine's CSP build, whose expression parser accepts a single
 * statement only. `@keydown.escape.window="close(); closeMobile()"` does not
 * error at build time — it throws on every keypress and silently disables the
 * handler. Five header variants shipped exactly that once. A semicolon in any
 * Alpine directive value is therefore a defect by construction.
 *
 * PHP spans (`<?php ... ?>`, `<?= ... ?>`) are stripped before matching so PHP
 * statement semicolons never false-positive.
 *
 * **Two modes, because the rule is not the theme's private business.** Given this
 * repository it scans `src/` and `dev/fixtures/`; given anything else it scans
 * that directory itself. A module author runs it over their own module and gets the
 * same answer, which matters: the hazard is Alpine's, not Nebula Storefront's, and an extension
 * author has no other way to see it — a second statement fails at runtime, on the
 * keypress, with nothing at build time to say so.
 *
 * Usage: node tools/lint-alpine-expressions.mjs [dir]
 */
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, dirname, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(process.argv[2] || join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..'));

/**
 * Directories to scan. In this repository the .phtml live under `src/`, and the sample
 * modules under `dev/fixtures/` are held to the rule too — a fixture that demonstrates the
 * contract while breaking it would be worse than no fixture. Anywhere else, the given
 * directory IS the tree to scan, which is what makes this runnable against a module.
 *
 * @returns {string[]} absolute directories
 */
function scanRoots() {
    const repoRoots = [...storefrontPackages(join(root, 'src')), join(root, 'dev/fixtures')].filter(existsSync);

    return repoRoots.length > 0 ? repoRoots : [root];
}

/**
 * The storefront packages under `src/`. The `module-nebula-*` packages joined this repository at the
 * consolidation (cookie consent, SEO, reviews, the product label bridge) and are not held to this
 * rule yet: SEO's admin templates use multi-statement `x-data` objects, which the admin's Alpine
 * accepts. Bringing them in is a follow-up, not part of the move.
 *
 * @returns {string[]} absolute directories, none when `src/` does not exist
 */
function storefrontPackages(src) {
    if (!existsSync(src)) {
        return [];
    }

    return readdirSync(src)
        .filter((name) => !name.startsWith('.') && !name.startsWith('module-nebula-'))
        .map((name) => join(src, name))
        .filter((dir) => statSync(dir).isDirectory());
}

/** @returns {string[]} every .phtml file under dir */
function phtmlFiles(dir) {
    const out = [];
    for (const name of readdirSync(dir)) {
        if (name === 'node_modules' || name === 'dist' || name.startsWith('.')) {
            continue;
        }
        const path = join(dir, name);
        const st = statSync(path);
        if (st.isDirectory()) {
            out.push(...phtmlFiles(path));
        } else if (name.endsWith('.phtml')) {
            out.push(path);
        }
    }
    return out;
}

// An Alpine directive attribute: x-*, @event, or :bound-attribute.
const DIRECTIVE = /\s(x-[\w.:@-]*|@[\w.:-]+|:[\w-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;

const findings = [];
const eventFindings = [];
for (const file of scanRoots().flatMap(phtmlFiles)) {
    const raw = readFileSync(file, 'utf8');
    // Strip PHP spans; keep line structure so reported line numbers hold.
    const stripped = raw.replace(/<\?(?:php|=)?[\s\S]*?(?:\?>|$)/g, (m) => m.replace(/[^\n]/g, ' '));
    for (const match of stripped.matchAll(DIRECTIVE)) {
        const value = (match[2] ?? match[3] ?? '').trim();
        const line = stripped.slice(0, match.index).split('\n').length;
        if (value.includes(';')) {
            findings.push(`${relative(root, file)}:${line}  ${match[1]}="${value}"`);
        }
        if (/\$event\b/.test(value)) {
            eventFindings.push(`${relative(root, file)}:${line}  ${match[1]}="${value}"`);
        }
    }
}

let hasErrors = false;
if (findings.length) {
    hasErrors = true;
    console.error(`Multi-statement Alpine expression${findings.length > 1 ? 's' : ''} (CSP build parses a single statement; put the logic in a component method):`);
    for (const f of findings) {
        console.error('  ' + f);
    }
}

if (eventFindings.length) {
    hasErrors = true;
    console.error(`$event in Alpine expression${eventFindings.length > 1 ? 's' : ''} (CSP build does not allow $event in directive expressions; use this.$event inside component method):`);
    for (const f of eventFindings) {
        console.error('  ' + f);
    }
}

if (hasErrors) {
    process.exit(1);
}
console.log('alpine expressions: single-statement & CSP compliant, OK');
