/**
 * NFT cookie consent banner (Magento_Cookie, cookie-restriction mode).
 *
 * The banner is server-rendered hidden whenever restriction mode is on. This
 * runs on every page (core bundle) and is FPC-safe: it reveals the banner only
 * when the `user_allowed_save_cookie` cookie is absent, and on "Allow" writes
 * that cookie (value + lifetime from the server, matching Magento's helper) so
 * the backend stops gating cookies. No RequireJS/Knockout.
 */
import { consentMap, hasConsent } from './util/storage';
import { globals } from './util/globals';

export default function initCookieNotice(): void {
    const el = document.querySelector<HTMLElement>('[data-nft-cookie-notice]');
    if (!el) {
        return;
    }
    const name = el.dataset.cookieName || 'user_allowed_save_cookie';
    // Consent is per website (issue #55): the cookie existing is not enough —
    // on a shared cookie domain it may carry another website's consent, an
    // empty map, or garbage. Only a valid entry for THIS website hides the banner.
    if (hasConsent()) {
        el.remove();
        return;
    }
    el.hidden = false;

    el.querySelector<HTMLButtonElement>('[data-nft-cookie-allow]')?.addEventListener('click', () => {
        // The server value is the current website's map entry
        // (Cookie helper getAcceptedSaveCookiesWebsiteIds). Merge it into
        // whatever valid map is already there, so consent granted on a
        // sibling website survives acceptance here.
        let accepted: Record<string, unknown> = {};
        try {
            const parsed = JSON.parse(el.dataset.cookieValue || '{}');
            if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
                accepted = parsed;
            }
        } catch {
            // fall through to the websiteId fallback below
        }
        if (!Object.keys(accepted).length) {
            accepted = { [String(globals().websiteId)]: 1 };
        }
        const merged = { ...(consentMap() || {}), ...accepted };
        const lifetime = parseInt(el.dataset.cookieLifetime || '31536000', 10);
        document.cookie = `${name}=${encodeURIComponent(JSON.stringify(merged))}; max-age=${lifetime}; path=/; SameSite=Lax`;
        el.remove();
        // Let consent-gated writers (dark mode, recently-viewed, the customerData
        // cache — see web/ts/util/storage.ts) persist now instead of next page.
        window.dispatchEvent(new CustomEvent('nft-consent-granted'));
    });
}
