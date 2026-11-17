/**
 * NFT core bundle — loaded on every page as an ES module (type="module") at the
 * end of <body> in root.phtml. Module scripts are deferred, so this runs after
 * the document is parsed.
 *
 * Owns Alpine: imports it, registers the components that live in the global
 * shell (header navigation, search, mini cart, account menu, and flash
 * messages), runs the form-key sync, and starts Alpine once the DOM is parsed.
 *
 * Per-page feature bundles (nft-catalog, nft-customer, …) are also ES modules.
 * They do not import Alpine; they register their own components against
 * window.Alpine inside an alpine:init listener (a listener only — no Alpine
 * access at module-eval time), so registration order is irrelevant. start() is
 * deferred to DOMContentLoaded, which fires only after every module script has
 * executed, so all feature listeners are attached before alpine:init fires, and
 * Alpine itself is bundled exactly once (here).
 */
// The theme stylesheet. Imported here so Vite owns it: injected with HMR in dev, and
// extracted to this entry's manifest `css` (a <link>) in the production build.
import '../css/app.css';
import Alpine from '@alpinejs/csp';
import htmlDialog from '@fylgja/alpinejs-dialog';
import initFormKey from './form-key';
import initBfcache from './bfcache';
import initCookieNotice from './cookie-notice';
import initRecaptcha from './recaptcha';
import initRecentlyCompared from './components/recently-compared';
import initQtyStepper from './qty-stepper';
import initDialogLightDismiss from './dialog-light-dismiss';
import initDialogCommand from './dialog-command';
import initReducedMotion from './reduced-motion';
import customerData from './store/customer-data';
import navigation from './components/navigation';
import navOverflow from './components/nav-overflow';
import messages from './components/messages';
import minicart from './components/minicart';
import customer from './components/customer';
import search from './components/search';
import theme from './components/theme';
import wishlist from './components/wishlist';
import compare from './components/compare';
import scope from './components/scope';
import accountEdit from './components/account-edit';
import passwordToggle from './components/password-toggle';
import dialog from './components/dialog';

Alpine.plugin(htmlDialog);

document.addEventListener('alpine:init', () => {
    // Shared private-content state (cart/customer/wishlist). Alpine runs the
    // store's init() once after start; the header components read from it.
    Alpine.store('customerData', customerData());

    Alpine.data('nftNavigation', navigation);
    Alpine.data('nftNavOverflow', navOverflow);
    Alpine.data('nftMessages', messages);
    Alpine.data('nftMinicart', minicart);
    Alpine.data('nftCustomer', customer);
    Alpine.data('nftSearch', search);
    Alpine.data('nftTheme', theme);
    Alpine.data('nftWishlist', wishlist);
    Alpine.data('nftCompare', compare);
    Alpine.data('nftScope', scope);
    Alpine.data('nftAccountEdit', accountEdit);
    Alpine.data('passwordToggle', passwordToggle);
    Alpine.data('nftDialog', dialog);

    // x-html is prohibited in the CSP build, but the theme needs to render a few
    // pieces of trusted server-rendered HTML (formatted prices, flash messages).
    // x-nfthtml evaluates a BARE PROPERTY (CSP-allowed) and assigns innerHTML in
    // JS — the value is the same server-escaped markup x-html carried, so the
    // trust model is unchanged; only the DOM write moves out of the expression.
    Alpine.directive(
        'nfthtml',
        (
            el: HTMLElement,
            { expression }: { expression: string },
            {
                evaluateLater,
                effect,
            }: {
                evaluateLater: <T>(exp: string) => (callback: (value: T) => void) => void;
                effect: (callback: () => void) => void;
            }
        ) => {
            const getHtml = evaluateLater<unknown>(expression);
            effect(() =>
                getHtml((value) => {
                    el.innerHTML = value == null ? '' : String(value);
                })
            );
        }
    );
});

// Expose Alpine so the per-page feature bundles can register against it.
window.Alpine = Alpine;

const start = (): void => {
    // Sync the form key from its cookie (FPC safe) before any form can post.
    initFormKey();
    // Refresh private content, the form key and open panels on a back/forward cache restore.
    initBfcache();
    // Reveal/dismiss the cookie-consent banner when restriction mode is on.
    initCookieNotice();
    // Bind protected forms; Google api.js is lazy-loaded on first interaction.
    initRecaptcha();
    // Recently-compared strip (vanilla, guarded by its island — renders on the
    // compare page + PDP; lives here because the compare page loads only nft-core).
    initRecentlyCompared();
    // Wire the −/+ buttons on any .qty-stepper (PDP + cart qty). Native input works
    // without this; the buttons are a progressive enhancement.
    initQtyStepper();
    // Backdrop close for closedby="any" dialogs (header side panels) where the browser lacks it.
    initDialogLightDismiss();
    // Open and close the header side panels where commandfor/command is unsupported.
    initDialogCommand();
    // Skip x-transition animations while the visitor prefers reduced motion.
    initReducedMotion();
    Alpine.start();
};

// Defer start() to DOMContentLoaded, which fires only after every module script
// (this bundle + the per-page feature bundles) has executed — so all feature
// alpine:init listeners are attached before Alpine.start() fires alpine:init.
// As a module this runs at readyState 'interactive', so we wait for DCL unless
// the document is already fully loaded (e.g. a late injection).
if (document.readyState === 'complete') {
    start();
} else {
    document.addEventListener('DOMContentLoaded', start);
}
