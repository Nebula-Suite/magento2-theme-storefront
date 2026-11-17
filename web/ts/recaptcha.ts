/**
 * NFT reCAPTCHA shim (Tier 4 CAPTCHA cluster) — no RequireJS / Knockout.
 *
 * Part of the core bundle (the footer newsletter form is on every page, so a
 * protected form can appear anywhere). It binds every protected form
 * (form[data-nft-recaptcha]) and LAZY-LOADS Google's api.js only on first
 * interaction with one — never on page load. That keeps catalog pages (PLP/PDP)
 * free of Google network requests until a shopper actually touches a protected
 * form. When no protected form is present the shim does nothing.
 *
 * Flow (reCAPTCHA v3 invisible): on first focus within a protected form, prewarm
 * api.js (so the token is ready by submit time); on submit, fetch a fresh token
 * via grecaptcha.execute(siteKey,{action}), write it into the hidden
 * g-recaptcha-response input, then re-submit. The backend's existing per-form
 * validation plugin verifies the token, so no backend change is needed.
 *
 * Integration notes:
 *  - `if (e.defaultPrevented) return` lets an earlier submit handler (e.g. the
 *    nftReview star-rating validate()) block submission before we spend a token.
 *  - We only intercept when the token field is empty; once set we let the native
 *    submit proceed. That is true of the SUCCESS path and was never true of the
 *    failure one: the catch below also re-submits, the token field is still empty
 *    there, and the listener re-entered and tried again, unbounded. Measured at 51
 *    handler runs from one user submit. So the empty field is not the guard; the
 *    per-form attempt below is, and the re-submit has to leave the submission
 *    algorithm's own window before it is allowed to happen at all. See resubmit().
 *  - requestSubmit() (not .submit()) re-runs native HTML5 validation and any
 *    other submit listeners, matching what a real button click would do.
 *  - Token is fetched at submit time, so v3's ~2-minute expiry never bites.
 */

interface GreCaptcha {
    ready(cb: () => void): void;
    execute(siteKey: string, options: { action: string }): Promise<string>;
}

declare const grecaptcha: GreCaptcha | undefined;

const SELECTOR = 'form[data-nft-recaptcha]';
const TOKEN_FIELD = 'input[name="g-recaptcha-response"]';

let apiPromise: Promise<void> | null = null;

/**
 * Forms that have already spent their one token attempt on the submit being handled.
 *
 * `loadApi()` memoises its promise including a rejected one, which is deliberate and stays:
 * once api.js is known to be unreachable — an ad blocker, a privacy extension, a corporate
 * proxy, a DNS failure, or any region where google.com does not resolve — every later call
 * rejects instantly instead of making the shopper wait out a network timeout before their
 * form submits. What that turned into is a loop, because the rejection handler re-submits
 * and the listener re-enters with the token field still empty.
 *
 * Keyed by form and not a boolean, so two protected forms on one page (the footer
 * newsletter is on every page) do not spend each other's attempt. A WeakSet so a form
 * removed from the document is not held alive by this.
 */
const attempted = new WeakSet<HTMLFormElement>();

/** Inject Google api.js once (v3, render=<siteKey>); resolves when grecaptcha is ready. */
function loadApi(siteKey: string): Promise<void> {
    if (apiPromise) {
        return apiPromise;
    }
    apiPromise = new Promise<void>((resolve, reject) => {
        const script = document.createElement('script');
        script.src = 'https://www.google.com/recaptcha/api.js?render=' + encodeURIComponent(siteKey);
        script.async = true;
        script.defer = true;
        script.onload = () => resolve();
        script.onerror = () => reject(new Error('reCAPTCHA api.js failed to load'));
        document.head.appendChild(script);
    });
    return apiPromise;
}

/** Fetch a fresh reCAPTCHA v3 token for an action (lazy-loads api.js once).
 *  Exported so non-form flows (the native checkout place-order fetch) can reuse it. */
export function getToken(siteKey: string, action: string): Promise<string> {
    return loadApi(siteKey).then(
        () =>
            new Promise<string>((resolve, reject) => {
                if (typeof grecaptcha === 'undefined') {
                    reject(new Error('grecaptcha unavailable'));
                    return;
                }
                grecaptcha.ready(() => grecaptcha.execute(siteKey, { action }).then(resolve, reject));
            })
    );
}

/**
 * Re-submit a form that has spent its attempt, and hand the next submit a fresh one.
 *
 * **The deferral is load-bearing, and it is not a delay.** A form carries a *firing
 * submission events* flag, set for the whole submission algorithm that a click or an Enter
 * press starts, and `requestSubmit()` returns silently while it is set. The catch below runs
 * in a microtask, which is inside that window, so calling `requestSubmit()` from there does
 * nothing at all: the shopper presses the button, the shim cancels the submit to fetch a
 * token, the token fetch fails instantly from the memoised rejection, and the re-submit
 * evaporates. No navigation, no message, no error. The button is dead for the rest of the
 * page.
 *
 * Measured in Chrome on a click-initiated submit: with the re-submit in a microtask the form
 * produces one submit event and never navigates; moved to a task it navigates. The success
 * path never met this, because fetching a real token is a network round trip and lands far
 * past the end of the submission algorithm. Only the instant-rejection path falls inside it,
 * which is exactly the path nobody exercises in the office.
 *
 * The same deferral is what makes the guard above necessary rather than merely tidy. Outside
 * the flag's window `requestSubmit()` really does re-dispatch, so an ungated re-submit loops
 * without bound, which is the reported defect.
 *
 * Releasing the attempt afterwards matters when the submit does not navigate: another
 * listener can still cancel it, and a shopper who presses the button again deserves a real
 * token attempt rather than a form that has quietly stopped asking for one.
 *
 * @param form the protected form to re-submit
 */
function resubmit(form: HTMLFormElement): void {
    setTimeout(() => {
        form.requestSubmit();
        attempted.delete(form);
    }, 0);
}

function bind(form: HTMLFormElement): void {
    const siteKey = form.dataset.recaptchaSitekey;
    if (!siteKey) {
        return;
    }
    const action = form.dataset.recaptchaAction || 'submit';

    // Prewarm api.js the moment the shopper engages the form, so the token is
    // ready by submit time. Once per form; no-op on pages never interacted with.
    form.addEventListener('focusin', () => void loadApi(siteKey).catch(() => {}), { once: true });

    form.addEventListener('submit', (event: SubmitEvent) => {
        if (event.defaultPrevented) {
            return; // another handler (e.g. review validation) blocked it
        }
        const input = form.querySelector<HTMLInputElement>(TOKEN_FIELD);
        if (!input || input.value) {
            return; // already tokened → let the native submit proceed
        }
        if (attempted.has(form)) {
            return; // this submit already spent its attempt → let it through, token or not
        }
        attempted.add(form);
        event.preventDefault();
        getToken(siteKey, action)
            .then((token) => {
                input.value = token;
                resubmit(form);
            })
            .catch(() => {
                // On failure submit anyway; the server-side validator decides. Not a
                // message to the shopper instead: this submits, so the page navigates and
                // a toast would be gone before it could be read.
                resubmit(form);
            });
    });
}

export default function initRecaptcha(): void {
    document.querySelectorAll<HTMLFormElement>(SELECTOR).forEach(bind);
}
