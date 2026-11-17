#!/usr/bin/env node
/**
 * CMS-JIT parity gate: the browser compiler and the Tailwind CLI must agree.
 *
 * The whole claim of this feature is that a class a merchant types compiles to what the same
 * class compiles to in a template. Two compilers make that a claim rather than a fact, and
 * nothing else in the pipeline checks it — the PHP unit tests cannot run Tailwind, and the
 * storefront cannot tell which compiler produced a row.
 *
 * It imports the BUILT bundle, not the TypeScript source, so what it tests is the artefact that
 * ships. That works because the bundle guards its own auto-start on `typeof document`, and
 * because it inlines Tailwind's stylesheets instead of reading them from disk — the two
 * properties that let it run in the admin also let it run here.
 *
 * The CLI side runs WITHOUT `--minify`. The shipped CLI path does minify, so real rows from the
 * two compilers differ in bytes; comparing minified output would be comparing the minifier, and
 * it lowers `width >= 30rem` to `min-width: 30rem` for the browserslist targets. Whitespace is
 * normalised for the same reason. What is asserted is the rules.
 *
 * It also checks the versions BEFORE it checks the output, because output parity between the two
 * JIT compilers is only half the promise. There are three copies of Tailwind in this project —
 * `@tailwindcss/vite` builds the storefront's own CSS, `@tailwindcss/cli` is what the server-side
 * JIT shells out to, and `tailwindcss` is what the admin browser bundle carries — and a class a
 * merchant types has to compile like the identical class in a template, which is a claim about all
 * three. Measured 2026-08-21 under carets: the vite plugin sat on 4.3.2 with its own nested copy
 * while the other two were 4.3.3, and neither this gate nor any other could see it.
 *
 * Run: `npm run jit:parity` (from web/).
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const WEB = join(dirname(fileURLToPath(import.meta.url)), '..', 'web');
const BUNDLE = join(WEB, '..', '..', 'magento2-nft-pro', 'view', 'adminhtml', 'web', 'js', 'nft-cms-jit.js');
const INPUT = join(WEB, 'css', 'jit.css');
const CLI = join(WEB, 'node_modules', '.bin', 'tailwindcss');

/*
 * Chosen to exercise the parts of jit.css that are easy to get wrong, not for coverage:
 * a spacing utility (the theme by reference), a project token (`--color-primary`, registered by
 * theme.css), the custom `dark` variant, Fylgja's `sm` breakpoint and shadows, the theme's own
 * xl/2xl override, an arbitrary value, and a variant stack.
 */
const PROBE = [
    'mt-8',
    'rounded-lg',
    'bg-primary',
    'text-on-primary',
    'sm:grid-cols-2',
    'hover:bg-primary-hover',
    'p-[3px]',
    'aspect-video',
    'text-fg',
    'shadow-lg',
    'xl:hidden',
    '2xl:flex',
    'ink',
];

const normalise = (css) =>
    css
        .replace(/\/\*![\s\S]*?\*\//g, '')
        .replace(/\s+/g, ' ')
        .trim();

/*
 * One Tailwind, three packages. Resolved from THIS project's node_modules rather than read from
 * package.json, because a caret range and a nested copy are exactly how they drifted last time —
 * what is declared is not what ran.
 */
const PACKAGES = ['tailwindcss', '@tailwindcss/vite', '@tailwindcss/cli'];
const versions = PACKAGES.map((name) => {
    // Read the manifest off disk rather than through require(): these packages do not export
    // ./package.json, and a nested copy is the case this exists to catch anyway.
    const at = join(WEB, 'node_modules', ...name.split('/'), 'package.json');
    return [name, JSON.parse(readFileSync(at, 'utf8')).version];
});
const distinct = new Set(versions.map(([, v]) => v));

if (distinct.size !== 1) {
    console.error('CMS-JIT parity FAILED — the Tailwind packages have drifted apart.\n');
    for (const [name, v] of versions) console.error(`  ${name.padEnd(20)} ${v}`);
    console.error('\nThe storefront bundle and a merchant-authored class would be compiled by different');
    console.error('Tailwinds. Pin all three to the same exact version in web/package.json.');
    process.exit(1);
}

const { compileClasses, compilerVersion } = await import(pathToFileURL(BUNDLE).href);

const browser = normalise(await compileClasses(readFileSync(INPUT, 'utf8'), PROBE));

// The CLI's temp input must sit beside jit.css: `@import "tailwindcss/utilities"` resolves
// through the theme's node_modules relative to the input file, not to the cwd.
const probeInput = join(WEB, 'css', `.jit-parity-${process.pid}.css`);
const out = join(mkdtempSync(join(tmpdir(), 'jit-parity-')), 'out.css');
let cli;
try {
    writeFileSync(probeInput, `${readFileSync(INPUT, 'utf8')}\n@source inline("${PROBE.join(' ')}");\n`);
    execFileSync(CLI, ['-i', probeInput, '-o', out], { cwd: WEB, stdio: 'pipe' });
    cli = normalise(readFileSync(out, 'utf8'));
} finally {
    rmSync(probeInput, { force: true });
    rmSync(dirname(out), { recursive: true, force: true });
}

if (browser !== cli) {
    console.error('CMS-JIT parity FAILED — the browser compiler and the CLI disagree.\n');
    console.error(`browser (tailwindcss ${compilerVersion}):\n${browser}\n`);
    console.error(`cli:\n${cli}\n`);
    console.error('If the Tailwind version moved, rebuild the admin bundle (npm run build:admin).');
    process.exit(1);
}

if (browser === '') {
    console.error('CMS-JIT parity FAILED — both compilers produced nothing for the probe list.');
    process.exit(1);
}

console.log(
    `CMS-JIT parity OK — ${PROBE.length} classes, ${browser.length} bytes, identical; ` +
    `tailwindcss ${compilerVersion} across all ${PACKAGES.length} packages.`,
);
