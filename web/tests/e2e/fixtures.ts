import { test as base, type Page } from '@playwright/test';

/**
 * A CSP violation as reported by the browser's `securitypolicyviolation` event.
 * `blocked` is the blockedURI; `directive` is e.g. `script-src` / `style-src`.
 */
export type CspViolation = { directive: string; blocked: string };

/** NFT boot state snapshot read from the page after Alpine has started. */
export type NftState = {
  alpine: boolean;
  alpineVersion: string | null;
  store: boolean;
  xdataRoots: number;
  xdataInited: number;
  cloakRemaining: number;
  modules: string[];
  csp: CspViolation[];
  /** Subset of `csp` whose directive mentions `script` — the control that matters. */
  scriptCsp: CspViolation[];
};

type NftFixtures = {
  /** Uncaught page errors captured over the page's lifetime. */
  pageErrors: string[];
};

/**
 * Extends the base `page` with a `securitypolicyviolation` collector installed
 * before any page script runs (so first-paint violations are caught), and adds a
 * `pageErrors` fixture. Mirrors the proven scratchpad `verify.cjs` capture.
 */
export const test = base.extend<NftFixtures>({
  page: async ({ page }, use) => {
    await page.addInitScript(() => {
      (window as unknown as { __csp: CspViolation[] }).__csp = [];
      document.addEventListener('securitypolicyviolation', (e) => {
        (window as unknown as { __csp: CspViolation[] }).__csp.push({
          directive: e.violatedDirective,
          blocked: e.blockedURI,
        });
      });
    });
    await use(page);
  },
  pageErrors: async ({ page }, use) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    await use(errors);
  },
});

export { expect } from '@playwright/test';

/** Read the NFT boot state (Alpine + CSP) from the live page. */
export async function readNftState(page: Page): Promise<NftState> {
  return page.evaluate(() => {
    const w = window as unknown as {
      Alpine?: { version?: string; store?: (n: string) => unknown };
      __csp?: CspViolation[];
    };
    const roots = [...document.querySelectorAll('[x-data]')] as Array<
      Element & { _x_dataStack?: unknown }
    >;
    const inited = roots.filter((el) => el._x_dataStack).length;
    const csp = w.__csp || [];
    return {
      alpine: typeof w.Alpine !== 'undefined',
      alpineVersion: (w.Alpine && w.Alpine.version) || null,
      store: !!(w.Alpine && w.Alpine.store && w.Alpine.store('customerData')),
      xdataRoots: roots.length,
      xdataInited: inited,
      cloakRemaining: document.querySelectorAll('[x-cloak]').length,
      modules: [...document.querySelectorAll('script[type=module][src]')].map((s) =>
        (s as HTMLScriptElement).src.split('/').pop() || ''
      ),
      csp,
      scriptCsp: csp.filter((v) => /script/i.test(v.directive)),
    };
  });
}
