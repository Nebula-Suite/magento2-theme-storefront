/**
 * CMS-JIT browser compiler (WS4c).
 *
 * Compiles the classes a merchant typed into a Nebula component's `css_classes` field, in the
 * admin's own browser, and posts the result back. It exists because the closed loop cannot be
 * closed on the server: a Composer install ships no `node_modules`, so `TailwindCliCompiler`
 * returns "not available" on exactly the machines that carry real content, and rows would sit
 * `pending` until somebody with a checkout ran the CLI.
 *
 * It lives in the THEME's node project rather than beside the module it ships into, because
 * that is what makes it the same Tailwind: this bundle is built against the theme's locked
 * `tailwindcss`, the one the storefront's own CSS is built with, so an authored `mt-*`
 * utility and a template's come from one compiler version. Build with `npm run build:admin`; the
 * output is committed into the Pro module's `view/adminhtml/web/js`.
 *
 * `jit.css` itself is not bundled: the server reads it from the theme and hands it over with the
 * work. The stylesheets it imports are bundled, see STYLESHEETS.
 */
import { compile } from 'tailwindcss';
import { version as tailwindVersion } from 'tailwindcss/package.json';
import themeCss from 'tailwindcss/theme.css?raw';
import utilitiesCss from 'tailwindcss/utilities.css?raw';
import fylgjaThemeCss from '@fylgja/tailwindcss/theme.css?raw';
import fylgjaTokensCss from '@fylgja/tokens/tailwind?raw';
import nftThemeCss from '../../css/theme.css?raw';

/** What the server rendered into the page for us. */
type Work = {
    endpoint: string;
    formKey: string;
    input: string;
    rows: { hash: string; classes: string[] }[];
};

/**
 * Every stylesheet `jit.css` reaches, inlined at build time because the browser has no
 * filesystem. The theme's own `theme.css` is among them, so editing it means rebuilding this
 * bundle; `npm run jit:parity` compares against the CLI, which reads it from disk.
 */
const STYLESHEETS: Record<string, string> = {
    'tailwindcss/theme': themeCss,
    'tailwindcss/theme.css': themeCss,
    'tailwindcss/utilities': utilitiesCss,
    'tailwindcss/utilities.css': utilitiesCss,
    '@fylgja/tailwindcss/theme': fylgjaThemeCss,
    '@fylgja/tailwindcss/theme.css': fylgjaThemeCss,
    '@fylgja/tokens/tailwind': fylgjaTokensCss,
    './theme.css': nftThemeCss,
};

async function loadStylesheet(id: string, base: string) {
    const content = STYLESHEETS[id];
    if (content === undefined) {
        throw new Error(`CMS-JIT cannot resolve "${id}" in the browser`);
    }

    return { path: id, base, content };
}

/**
 * Compile one class list.
 *
 * The candidates go to `build()` as an array rather than into an `@source inline(...)` line the
 * way the CLI has to do it. That removes the CLI's one sharp edge here: there is no string
 * interpolation into a directive, so a class token cannot end a quoted string and be read as
 * CSS.
 */
export async function compileClasses(input: string, classes: string[]): Promise<string> {
    const compiler = await compile(input, { base: '/', loadStylesheet });

    return compiler.build(classes).trim();
}

export const compilerVersion = tailwindVersion;

function work(): Work | null {
    const el = document.getElementById('nft-cms-jit-data');
    if (el === null) {
        return null;
    }

    try {
        return JSON.parse(el.textContent ?? '') as Work;
    } catch {
        return null;
    }
}

async function post(job: Work, hash: string, css: string): Promise<void> {
    const body = new FormData();
    body.append('form_key', job.formKey);
    body.append('classes_hash', hash);
    body.append('css', css);
    body.append('compiler_version', compilerVersion);

    await fetch(job.endpoint, { method: 'POST', body, credentials: 'same-origin' });
}

/**
 * Compile everything the server said was pending, one row at a time.
 *
 * Sequential rather than parallel: each compile is a few milliseconds of main-thread work on a
 * page the merchant is trying to use, and the list is short by construction (the server caps
 * it). Failing one row must not stop the others — a class list that cannot compile is a bad
 * class list, not a broken queue.
 */
async function run(): Promise<void> {
    const job = work();
    if (job === null || job.rows.length === 0) {
        return;
    }

    for (const row of job.rows) {
        try {
            const css = await compileClasses(job.input, row.classes);
            if (css !== '') {
                await post(job, row.hash, css);
            }
        } catch (e) {
            console.warn('CMS-JIT could not compile a row', row.hash, e);
        }
    }
}

if (typeof document !== 'undefined') {
    // requestIdleCallback where it exists: this is background work on somebody else's page.
    const start = () => void run();
    if ('requestIdleCallback' in window) {
        window.requestIdleCallback(start, { timeout: 5000 });
    } else {
        setTimeout(start, 500);
    }
}
