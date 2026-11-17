#!/usr/bin/env node
/**
 * lighthouse-budget — fail on a Core Web Vitals regression (issue #76 / T-37).
 *
 * The theme carries real LCP work (fetchpriority on the banner and first card,
 * eager loading above the fold) and a "top-tier CWV" claim nobody had measured.
 * This makes the claim falsifiable: Lighthouse runs against PLP and PDP and the
 * run exits 1 when LCP or CLS breaches the budget in tools/lighthouse-budgets.json.
 *
 * Budgets gate REGRESSION, not aspiration. The recorded baseline (PLP 1504 ms,
 * PDP 1203 ms, CLS 0 on 2026-09-11) was measured on a developer Mac against a
 * developer-mode store — it is a regression reference, NOT a production CWV
 * claim, and must not be quoted as one. The issue's production-hardware
 * measurement remains open until this runs against a production-mode install.
 *
 * WHERE THIS RUNS: on demand and before a release, never per push — it needs a
 * live store, like test:skins. CI wiring belongs with the (disabled) E2E
 * workflow and is the owner's call. A gate nobody schedules is a script, so the
 * release procedure is the schedule until CI takes it.
 *
 * Store resolution mirrors the Playwright configs: NFT_BASE_URL, else ask the
 * Magento install this checkout sits in. No literal fallback.
 *
 * Usage:  node tools/lighthouse-budget.mjs [--runs N] [--json]
 *         (from web/: npm run perf:budget)
 * Needs a reachable store and Chrome; point CHROME at a Chrome-for-Testing
 * binary, as for the Playwright suites.
 */

import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const TOOLS = dirname(fileURLToPath(import.meta.url));
const WEB = join(TOOLS, '../web');
const BUDGETS = JSON.parse(readFileSync(join(TOOLS, 'lighthouse-budgets.json'), 'utf8'));

// This file lives at the package root (in tools/), but its dependencies are
// the THEME's, installed under web/node_modules — so resolve them from web/, the same
// anchoring the npm script (`node ../tools/…` from web/) implies.
const requireFromWeb = createRequire(join(WEB, 'package.json'));
const { default: lighthouse } = await import(pathToFileURL(requireFromWeb.resolve('lighthouse')).href);
const chromeLauncher = await import(pathToFileURL(requireFromWeb.resolve('chrome-launcher')).href);

const args = process.argv.slice(2);
const RUNS = Math.max(1, Number(args[args.indexOf('--runs') + 1]) || 1);
const JSON_OUT = args.includes('--json');

/**
 * The storefront URL: NFT_BASE_URL, else the install this checkout sits in
 * (a JS port of tests/magento.ts#storeBaseUrl — tools run under plain node).
 *
 * @returns {string|null}
 */
function storeBaseUrl() {
  if (process.env.NFT_BASE_URL) return process.env.NFT_BASE_URL.replace(/\/$/, '');

  let dir = process.cwd();
  for (let i = 0; i < 8; i++) {
    if (existsSync(join(dir, 'bin/magento'))) break;
    const parent = dirname(dir);
    if (parent === dir) return null;
    dir = parent;
  }
  if (!existsSync(join(dir, 'bin/magento'))) return null;

  for (const path of ['web/secure/base_url', 'web/unsecure/base_url']) {
    try {
      const value = execFileSync('php', ['bin/magento', 'config:show', path], {
        cwd: dir,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'ignore'],
      }).trim();
      if (/^https?:\/\//.test(value)) return value.replace(/\/$/, '');
    } catch {
      // Not configured here; try the next path.
    }
  }
  return null;
}

/**
 * Median of the numeric values, so one cold-cache outlier cannot fail the gate
 * (or hide a real regression) on multi-run invocations.
 *
 * @param {number[]} values
 * @returns {number}
 */
function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}

const base = storeBaseUrl();
if (!base) {
  console.error('lighthouse-budget: no store. Set NFT_BASE_URL or run inside a Magento install.');
  process.exit(2);
}

const chrome = await chromeLauncher.launch({
  chromePath: process.env.CHROME,
  chromeFlags: ['--headless=new', '--ignore-certificate-errors'],
});

const results = [];
let failed = false;
try {
  for (const [name, budget] of Object.entries(BUDGETS.pages)) {
    const override = process.env[`NFT_${name.toUpperCase()}_PATH`];
    const url = base + (override || budget.path);

    const lcpRuns = [];
    const clsRuns = [];
    for (let i = 0; i < RUNS; i++) {
      const run = await lighthouse(url, {
        port: chrome.port,
        onlyCategories: ['performance'],
        output: 'json',
        logLevel: 'error',
      });
      const loadError = run.lhr.runtimeError;
      if (loadError) {
        console.error(
          `lighthouse-budget: ${url} failed to load (${loadError.message}), set NFT_${name.toUpperCase()}_PATH`
        );
        failed = true;
        break;
      }
      const audits = run.lhr.audits;
      lcpRuns.push(audits['largest-contentful-paint'].numericValue);
      clsRuns.push(audits['cumulative-layout-shift'].numericValue);
    }

    if (failed) break;

    results.push({
      page: name,
      url,
      lcp: Math.round(median(lcpRuns)),
      cls: Number(median(clsRuns).toFixed(3)),
      budget: { lcp: budget.lcp, cls: budget.cls },
      pass: median(lcpRuns) <= budget.lcp && median(clsRuns) <= budget.cls,
    });
  }
} finally {
  chrome.kill();
}

if (failed) process.exit(2);

if (JSON_OUT) {
  console.log(JSON.stringify(results, null, 2));
} else {
  console.log('\n  CWV budget (median of ' + RUNS + ' run(s), mobile emulation)');
  console.log('  page  LCP ms (budget)   CLS (budget)   result');
  for (const r of results) {
    console.log(
      `  ${r.page.padEnd(5)} ${String(r.lcp).padStart(6)} (${r.budget.lcp})   ` +
      `${String(r.cls).padStart(6)} (${r.budget.cls})    ${r.pass ? 'OK' : 'OVER BUDGET'}`
    );
  }
  console.log('');
}

process.exit(results.every((r) => r.pass) ? 0 : 1);
