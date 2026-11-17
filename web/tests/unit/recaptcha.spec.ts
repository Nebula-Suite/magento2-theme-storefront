/**
 * The reCAPTCHA shim's submit handler, and the loop it used to be.
 *
 * `loadApi()` memoises its promise including a rejected one. That memoisation is
 * deliberate and still there: once api.js is known to be unreachable, every later call
 * rejects instantly rather than making a shopper wait out a network timeout. What it
 * turned into is the bug. The rejection handler re-submitted the form, the token field was
 * still empty because no token had been fetched, so the listener re-entered, `getToken()`
 * rejected instantly from the cache, and it re-submitted again. Measured at 51 handler runs
 * from one user submit, with the tab unresponsive.
 *
 * It fires whenever api.js cannot load: an ad blocker, a privacy extension, a corporate
 * proxy, a DNS failure, or any region where google.com does not resolve. The shim binds
 * login, register, forgot password, contact, newsletter, review and send-to-friend, and the
 * footer newsletter form is on every page.
 *
 * So the assertions here are about **how many times the handler runs**, not about what it
 * writes. Every case counts submit events in the capture phase, which is one count per
 * handler run because the handler is bound to the same event.
 *
 * Two environment notes, both of which will otherwise waste an hour:
 *
 * jsdom does not fetch an external script, so neither `onload` nor `onerror` ever fires on
 * its own and the api.js promise would hang forever. `interceptApiScript()` dispatches the
 * outcome instead, which is also what makes "cannot load" testable at all.
 *
 * jsdom does not enforce the *firing submission events* flag, so the deferral in `resubmit()`
 * cannot be asserted here. It was measured in Chrome instead, and the counts below hold in
 * both because the deferral only moves when the re-submit happens, not whether it does.
 *
 * jsdom has no navigation, so an uncancelled submit logs a "not implemented" error. Every
 * form here carries a last-registered listener that cancels, which is also closer to the
 * real thing than it looks: navigation is exactly what stops the loop in production some of
 * the time, and it is the case where a bounded handler matters least. Cancelling models the
 * page that stays.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
// Vite's ?raw suffix hands over the file's text. The alternative is resolving a path at
// runtime, and this spec is about the source rather than about where the runner started.
import recaptchaSource from '../../ts/recaptcha?raw';

const SITE_KEY = 'test-site-key';

/** Grecaptcha's shape as the shim uses it, so a stub does not need the real global's type. */
type GrecaptchaStub = {
    ready(cb: () => void): void;
    execute(siteKey: string, options: { action: string }): Promise<string>;
};

/**
 * Make the injected api.js script resolve or fail, since jsdom will not load it.
 *
 * @param outcome what the browser would have done with the request
 */
function interceptApiScript(outcome: 'load' | 'error'): void {
    const append = document.head.appendChild.bind(document.head);

    vi.spyOn(document.head, 'appendChild').mockImplementation(<T extends Node>(node: T): T => {
        const appended = append(node);

        if (node instanceof HTMLScriptElement && node.src.includes('recaptcha')) {
            queueMicrotask(() => node.dispatchEvent(new Event(outcome)));
        }

        return appended as T;
    });
}

/**
 * Count submit events on a form, tripping at a bound instead of letting a loop run.
 *
 * The bound exists so a regression FAILS instead of hanging the shared serial runner:
 * the old unbounded resubmit chain never yields the event loop, so `testTimeout`
 * cannot fire and the worker wedges until something kills it (measured at 3 minutes).
 * The counter is registered before the shim binds, so at the bound it cancels the
 * event and cuts the shim's listener off with stopImmediatePropagation — a throw
 * alone would not, since dispatch continues past a throwing listener. The chain
 * breaks, the event loop comes back, and the run-count assertion reports the miss in
 * milliseconds. Eleven runs is not acceptable; it is the tripwire.
 *
 * Every form the shim binds in this file must carry one, including hand-built ones:
 * one unbounded form is enough to wedge the runner.
 *
 * @param form the form whose submits to count — call BEFORE initShim()
 * @returns a reader for the current count
 */
function countRuns(form: HTMLFormElement): () => number {
    const BOUND = 10;
    let runs = 0;

    form.addEventListener('submit', (event) => {
        runs += 1;
        if (runs > BOUND) {
            event.preventDefault();
            event.stopImmediatePropagation();
            throw new Error(`reCAPTCHA submit handler ran ${runs} times; the retry guard is gone`);
        }
    }, true);

    return () => runs;
}

/**
 * A protected form, plus a count of how many times a submit event reached the handler.
 *
 * @param withTokenField whether the hidden g-recaptcha-response input is present
 */
function protectedForm(withTokenField = true): { form: HTMLFormElement; runs: () => number } {
    document.body.innerHTML = `
        <form data-nft-recaptcha
              data-recaptcha-sitekey="${SITE_KEY}"
              data-recaptcha-action="login"
              action="/customer/account/loginPost">
            ${withTokenField ? '<input type="hidden" name="g-recaptcha-response" value="">' : ''}
            <button type="submit">Sign in</button>
        </form>`;

    const form = document.querySelector('form') as HTMLFormElement;
    return { form, runs: countRuns(form) };
}

/** Cancel whatever is left, so jsdom never reaches navigation. Register last. */
function swallowNavigation(form: HTMLFormElement): void {
    form.addEventListener('submit', (event) => event.preventDefault());
}

/**
 * Let the promise chain inside the handler settle, and the deferred re-submit run.
 *
 * Two tasks rather than one: the handler's re-submit is deliberately deferred to a task of
 * its own, because a form's *firing submission events* flag makes `requestSubmit()` a silent
 * no-op while the submission algorithm a click started is still running. One tick would
 * measure the state before that task, which is the state where nothing has happened yet.
 */
async function settle(): Promise<void> {
    await new Promise((resolve) => setTimeout(resolve, 0));
    await new Promise((resolve) => setTimeout(resolve, 0));
}

/**
 * Bind the shim to the current document with a fresh module state.
 *
 * The memoised api.js promise and the per-form attempt set are module-level, so without
 * resetting them the second test in this file would inherit the first one's verdict.
 */
async function initShim(): Promise<void> {
    vi.resetModules();
    const { default: initRecaptcha } = await import('../../ts/recaptcha');
    initRecaptcha();
}

beforeEach(() => {
    document.body.innerHTML = '';
});

afterEach(() => {
    vi.restoreAllMocks();
    Reflect.deleteProperty(globalThis, 'grecaptcha');
});

describe('a submit when reCAPTCHA cannot be reached', () => {
    it('runs the handler twice, not fifty-one times', async () => {
        interceptApiScript('error');
        const { form, runs } = protectedForm();
        await initShim();
        swallowNavigation(form);

        form.requestSubmit();
        await settle();

        // One for the shopper's submit, one for the re-submit the catch performs. The
        // second is what the guard has to survive, because the token field is still empty.
        expect(runs()).toBe(2);
    });

    it('still submits, so the server decides rather than the shim', async () => {
        interceptApiScript('error');
        const { form } = protectedForm();
        await initShim();

        let reached = false;
        form.addEventListener('submit', (event) => {
            if (!event.defaultPrevented) {
                reached = true;
            }
            event.preventDefault();
        });

        form.requestSubmit();
        await settle();

        expect(reached).toBe(true);
    });

    it('leaves the token field empty rather than inventing a value', async () => {
        interceptApiScript('error');
        const { form } = protectedForm();
        await initShim();
        swallowNavigation(form);

        form.requestSubmit();
        await settle();

        expect(form.querySelector<HTMLInputElement>('input[name="g-recaptcha-response"]')?.value).toBe('');
    });

    it('gives the next submit a fresh attempt rather than going quiet for the page', async () => {
        // The attempt is spent per submit, not per page load. A form whose submit was
        // cancelled by another listener is still on screen, and a shopper who presses the
        // button again should get a real token attempt, not a form that stopped asking.
        interceptApiScript('error');
        const { form, runs } = protectedForm();
        await initShim();
        swallowNavigation(form);

        form.requestSubmit();
        await settle();
        form.requestSubmit();
        await settle();

        expect(runs()).toBe(4);
    });
});

describe('a submit when reCAPTCHA answers', () => {
    beforeEach(() => {
        const grecaptcha: GrecaptchaStub = {
            ready: (cb) => cb(),
            execute: () => Promise.resolve('a-real-token'),
        };
        Reflect.set(globalThis, 'grecaptcha', grecaptcha);
    });

    it('writes the token and submits exactly once', async () => {
        interceptApiScript('load');
        const { form, runs } = protectedForm();
        await initShim();
        swallowNavigation(form);

        form.requestSubmit();
        await settle();

        expect(form.querySelector<HTMLInputElement>('input[name="g-recaptcha-response"]')?.value).toBe(
            'a-real-token'
        );
        // Two events, one real submit: the first was cancelled to fetch the token, the
        // second carries it and passes straight through.
        expect(runs()).toBe(2);
    });

    it('does not intercept a submit that already carries a token', async () => {
        interceptApiScript('load');
        const { form, runs } = protectedForm();
        const input = form.querySelector<HTMLInputElement>('input[name="g-recaptcha-response"]');
        input!.value = 'already-there';
        await initShim();
        swallowNavigation(form);

        form.requestSubmit();
        await settle();

        expect(runs()).toBe(1);
        expect(input!.value).toBe('already-there');
    });
});

describe('submits the shim must keep its hands off', () => {
    it('stands aside when another handler has already blocked the submit', async () => {
        // The review star-rating validator cancels before we spend a token, and it is
        // registered on the form ahead of us.
        interceptApiScript('error');
        const { form, runs } = protectedForm();
        form.addEventListener('submit', (event) => event.preventDefault());
        await initShim();

        form.requestSubmit();
        await settle();

        expect(runs()).toBe(1);
    });

    it('does nothing on a protected form with no token field to fill', async () => {
        interceptApiScript('error');
        const { form, runs } = protectedForm(false);
        await initShim();
        swallowNavigation(form);

        form.requestSubmit();
        await settle();

        expect(runs()).toBe(1);
    });

    it('spends one form\'s attempt without spending another\'s', async () => {
        // The footer newsletter form is on every page, so two protected forms on one
        // document is the normal case rather than the edge one. A boolean would have let
        // the first failure disarm the second form.
        interceptApiScript('error');
        document.body.innerHTML = `
            <form id="a" data-nft-recaptcha data-recaptcha-sitekey="${SITE_KEY}" action="/a">
                <input type="hidden" name="g-recaptcha-response" value="">
            </form>
            <form id="b" data-nft-recaptcha data-recaptcha-sitekey="${SITE_KEY}" action="/b">
                <input type="hidden" name="g-recaptcha-response" value="">
            </form>`;

        const a = document.querySelector('#a') as HTMLFormElement;
        const b = document.querySelector('#b') as HTMLFormElement;
        countRuns(a); // hand-built forms need the tripwire too, see countRuns
        const bRuns = countRuns(b);

        await initShim();
        swallowNavigation(a);
        swallowNavigation(b);

        a.requestSubmit();
        await settle();
        b.requestSubmit();
        await settle();

        expect(bRuns()).toBe(2);
    });
});

describe('the invariant behind all of it', () => {
    it('reaches requestSubmit() from exactly one place, and only out of a task', async () => {
        // "No requestSubmit() is reachable from a .catch() without a guard" is a property of
        // the shape of the file, not of any one run, and the loop existed because the catch
        // called it directly. Funnelling every call through resubmit() is what keeps the
        // attempt released in one place too, so this asserts the funnel still has one inlet.
        //
        // The deferral is asserted here rather than by behaviour because jsdom does not
        // enforce the flag that makes it necessary. Chrome does, and without it the failure
        // path silently does nothing at all instead of submitting.
        const calls = recaptchaSource.match(/\.requestSubmit\(/g) ?? [];

        expect(calls).toHaveLength(1);
        expect(recaptchaSource).toMatch(
            /function resubmit\([^)]*\): void \{\s*setTimeout\(\(\) => \{\s*form\.requestSubmit\(\);/
        );
    });
});
