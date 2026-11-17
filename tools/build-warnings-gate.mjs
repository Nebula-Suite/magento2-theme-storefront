#!/usr/bin/env node
/**
 * Vite build that FAILS on any CSS parse warning (issue #43, T-04 residual).
 *
 * T-04's lesson: a malformed comment produced one build warning, the build
 * stayed green, and the theme-wide template scan silently stopped — the bundle
 * shipped 2 kB short and no gate saw it. Under the current Tailwind that exact
 * defect is a hard error, but esbuild still downgrades CSS syntax errors to
 * `▲ [WARNING] … [css-syntax-error]` and exits 0 (measured: a malformed @media
 * prelude builds green with two warnings). A parse warning in this build is
 * always a defect, so it fails here rather than scrolling past.
 *
 * Lightning CSS reports its own warnings while minifying, under a
 * `Found N warning(s) while optimizing generated CSS` header, and drops the
 * rule it cannot parse (issue #885: Fylgja's divide-y padding rule vanished
 * from the bundle that way while this gate stayed green). Those count too.
 *
 * Runs `npm run build`, NOT vite directly: the build script chains its own
 * gates (`source:paths` since T-22, and whatever joins it later), and spawning
 * vite here would silently drop them from CI — the exact wired-but-not-running
 * failure this whole gate family exists to prevent. One prelude, one place.
 *
 * Usage: node tools/build-warnings-gate.mjs   (from web/)
 */
import { spawnSync } from 'node:child_process';

// shell on Windows only: npm resolves to npm.cmd there, which spawnSync
// cannot exec directly.
const result = spawnSync('npm', ['run', 'build'], { encoding: 'utf8', shell: process.platform === 'win32' });
const output = (result.stdout || '') + (result.stderr || '');
process.stdout.write(output);

if (result.status !== 0) {
    process.exit(result.status ?? 1);
}

const warnings = output
    .split('\n')
    .filter((line) => /\[WARNING\]|Unexpected token|Found \d+ warnings? while optimizing/i.test(line));

if (warnings.length) {
    console.error(
        `\nbuild-warnings-gate: the build succeeded but emitted ${warnings.length} parse warning(s):`
    );
    for (const w of warnings) console.error('  ' + w.trim());
    console.error(
        'A CSS parse warning here has already shipped a silently truncated bundle once (T-04). Fix the source.'
    );
    process.exit(1);
}
console.log('build-warnings-gate: build clean, 0 parse warnings.');
