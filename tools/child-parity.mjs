/**
 * Fails when the child theme template's web/package.json drifts from the parent's. The Tailwind
 * packages must be the same exact versions (three copies of one compiler), and every other
 * package the parent builds with must be declared by the child at the same range, so an own
 * build of the child compiles what the parent compiles.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const read = (file) => JSON.parse(readFileSync(file, 'utf8'));
const parent = read(join(here, '../web/package.json'));
const child = read(join(here, '../../magento2-theme-storefront-child/web/package.json'));

const declared = (pkg) => ({ ...pkg.devDependencies, ...pkg.dependencies });
const parentDeps = declared(parent);
const childDeps = declared(child);

const TAILWIND = ['tailwindcss', '@tailwindcss/vite', '@tailwindcss/cli'];
const SHARED = [/^@fylgja\//, /^@alpinejs\//, /^alpinejs$/, /^vite$/, /^typescript$/];

const names = Object.keys(parentDeps).filter(
    (name) => TAILWIND.includes(name) || SHARED.some((pattern) => pattern.test(name)),
);

const problems = [];
for (const name of names) {
    if (!(name in childDeps)) {
        problems.push(`${name} is in the parent (${parentDeps[name]}) but missing from the child`);
    } else if (childDeps[name] !== parentDeps[name]) {
        problems.push(`${name}: parent ${parentDeps[name]}, child ${childDeps[name]}`);
    }
}
for (const name of TAILWIND) {
    if (/^[\^~]/.test(childDeps[name] ?? '')) {
        problems.push(`${name} must be an exact version in the child, found ${childDeps[name]}`);
    }
}

if (problems.length > 0) {
    console.error('Child theme parity FAILED. src/magento2-theme-storefront-child/web/package.json drifted from the parent:\n');
    for (const problem of problems) {
        console.error(`  ${problem}`);
    }
    process.exit(1);
}
console.log(`Child theme parity OK (${names.length} packages match the parent).`);
