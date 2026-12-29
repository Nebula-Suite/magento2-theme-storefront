import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Talking to the Magento install the tests are pointed at: where it is, what its
 * storefront URL is, and which skin is active.
 *
 * Point `MAGENTO_ROOT` at the install, or let it be discovered by walking up from
 * here (the dev layout: <root>/package-source/frontend/src/<pkg>/web).
 */
export function magentoRoot(): string | null {
  if (process.env.MAGENTO_ROOT) {
    const explicit = resolve(process.env.MAGENTO_ROOT);
    return existsSync(join(explicit, 'bin/magento')) ? explicit : null;
  }

  let dir = process.cwd();
  for (let i = 0; i < 8; i++) {
    if (existsSync(join(dir, 'bin/magento'))) return dir;
    const parent = dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return null;
}

function magento(root: string, args: string[]): void {
  execFileSync('php', ['bin/magento', ...args], { cwd: root, stdio: 'pipe' });
}

/**
 * The storefront URL of that install, asked of the install rather than assumed.
 *
 * This used to be a literal in both Playwright configs — one developer's hostname,
 * committed. Everyone else's run silently pointed at a machine that was not theirs: on
 * this install the Nebula suite failed with "no Nebula components rendered", which reads
 * exactly like a broken seed and is not one. A wrong store is worse than no store,
 * because no store SKIPS and a wrong store FAILS for the wrong reason.
 *
 * `web/secure/base_url` first, because that is what a storefront with TLS serves and both
 * suites need HTTPS for the skin cookie and the CSP. It is routinely unset — a Valet-style
 * install serves HTTPS off the unsecure value — so fall back rather than treating an empty
 * answer as an answer. Anything that is not an absolute http(s) URL is discarded: config
 * values can hold `{{unsecure_base_url}}`-style placeholders, and half-resolving one would
 * hand Playwright a URL that fails somewhere less obvious.
 *
 * Returns null when there is no install to ask. Callers put `STOREFRONT_BASE_URL` ahead of this,
 * so a remote store in CI needs no install at all.
 */
export function storeBaseUrl(root: string | null = magentoRoot()): string | null {
  if (root === null) return null;

  for (const path of ['web/secure/base_url', 'web/unsecure/base_url']) {
    try {
      const value = execFileSync('php', ['bin/magento', 'config:show', path], {
        cwd: root,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'ignore'],
      }).trim();
      if (/^https?:\/\//.test(value)) return value.replace(/\/$/, '');
    } catch {
      // Not configured at this path, or no CLI. Try the next one, then give up.
    }
  }

  return null;
}

/** Cache types a skin or menu switch has to drop, and nothing else: the Redis behind them is shared with other installs. */
const RENDER_CACHES = ['config', 'full_page', 'block_html', 'layout'];

/**
 * Drop the render caches, leaving every other cache type and any other install's Redis data alone.
 *
 * @param root The Magento install.
 */
export function cleanRenderCaches(root: string): void {
  magento(root, ['cache:clean', ...RENDER_CACHES]);
}

/** A config scope as the CLI names it. */
export type Scope = { scope: 'default' | 'websites' | 'stores'; code?: string };

const SKIN_PATH = 'nebula_storefront/skin/active';

/**
 * The store under test, as a URL: `STOREFRONT_BASE_URL`, else the install's own base URL.
 *
 * @returns The URL without a trailing slash, or null when neither is known.
 */
export function baseUrl(): string | null {
  return process.env.STOREFRONT_BASE_URL?.replace(/\/$/, '') || storeBaseUrl();
}

/**
 * A config value saved at exactly one scope.
 *
 * @param root The Magento install.
 * @param path The config path.
 * @param scope The scope to read.
 * @returns The saved value, or an empty string when that scope holds none.
 */
function scopeValue(root: string, path: string, { scope, code }: Scope): string {
  const args = scope === 'default' ? [] : [`--scope=${scope}`, `--scope-code=${code}`];
  try {
    return execFileSync('php', ['bin/magento', 'config:show', ...args, path], {
      cwd: root,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
  } catch {
    return '';
  }
}

/**
 * The codes of every store view, admin excluded.
 *
 * @param root The Magento install.
 * @returns The store view codes in `store:list` order.
 */
export function storeCodes(root: string): string[] {
  const list = execFileSync('php', ['bin/magento', 'store:list'], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  return [...list.matchAll(/^\|\s*\d+\s*\|\s*\d+\s*\|\s*\d+\s*\|[^|]*\|\s*(\S+)\s*\|/gm)]
    .map((m) => m[1])
    .filter((code) => code !== 'admin');
}

/**
 * The skin a store view saves at its own scope, and the URL it serves on.
 *
 * @param root The Magento install.
 * @param code The store view code.
 * @returns The store-scope skin (empty when it inherits) and the store view's own base URL
 *   without a trailing slash (empty when it serves from the default scope's URL).
 */
export function storeView(root: string, code: string): { skin: string; url: string } {
  const url = scopeValue(root, 'web/secure/base_url', { scope: 'stores', code })
    || scopeValue(root, 'web/unsecure/base_url', { scope: 'stores', code });
  return {
    skin: scopeValue(root, SKIN_PATH, { scope: 'stores', code }),
    url: /^https?:\/\//.test(url) ? url.replace(/\/$/, '') : '',
  };
}

/**
 * The code of the store view that serves the store under test.
 *
 * A store view with its own base URL wins; a store without one is served from the default
 * scope's URL, which belongs to the `default` view.
 *
 * @param root The Magento install.
 * @param url The storefront URL under test.
 * @returns The store view code.
 */
export function storeCodeFor(root: string, url: string | null = baseUrl()): string {
  const normalise = (value: string): string => value.replace(/\/$/, '');
  for (const code of storeCodes(root)) {
    for (const path of ['web/secure/base_url', 'web/unsecure/base_url']) {
      const own = scopeValue(root, path, { scope: 'stores', code });
      if (url !== null && own !== '' && normalise(own) === url) return code;
    }
  }
  return 'default';
}

/**
 * Every scope that can set the skin the store under test shows: its store view, its website and
 * the default scope. A saved value at a narrower scope beats the default, so a switch that writes
 * only the default is silently ignored on a shop that sets a skin per store view.
 *
 * @param root The Magento install.
 * @param code The store view, by default the one serving the store under test.
 * @returns The scopes, narrowest first.
 */
export function skinScopes(root: string, code: string = storeCodeFor(root)): Scope[] {
  return [
    { scope: 'stores', code },
    { scope: 'websites', code: 'base' },
    { scope: 'default' },
  ];
}

/** The skin saved at each scope that can set it, keyed by scope. */
export type SkinSnapshot = Array<{ scope: Scope; value: string }>;

/**
 * Record the skin each winning scope holds now, to put back after a suite.
 *
 * @param root The Magento install.
 * @param code The store view, by default the one serving the store under test.
 * @returns The saved values; an empty value means the scope was unset.
 */
export function snapshotSkin(root: string, code?: string): SkinSnapshot {
  return skinScopes(root, code).map((scope) => ({ scope, value: scopeValue(root, SKIN_PATH, scope) }));
}

function setSkinAt(root: string, { scope, code }: Scope, skin: string): void {
  const args = scope === 'default' ? [] : [`--scope=${scope}`, `--scope-code=${code}`];
  magento(root, ['config:set', ...args, SKIN_PATH, skin]);
}

/**
 * Switch the skin the store under test shows, and drop the render caches.
 *
 * The skin is store configuration resolved at render time and baked into the full-page
 * cache, so a cross-skin comparison has to switch it and clean the caches, as a human would.
 * It is written at every scope that wins, not just the default one, so a store-view row left
 * by a shop's own skin cannot overrule the switch. An empty skin clears all of them.
 *
 * `cache:clean` of named types, never `cache:flush`: a flush empties the Redis databases
 * shared with other installs.
 *
 * @param root The Magento install.
 * @param skin The skin code, or an empty string to clear.
 * @param code The store view, by default the one serving the store under test.
 */
export function setSkin(root: string, skin: string, code?: string): void {
  for (const scope of skinScopes(root, code)) setSkinAt(root, scope, skin);
  cleanRenderCaches(root);
}

/**
 * Put the skin back to what a snapshot recorded, scope by scope.
 *
 * @param root The Magento install.
 * @param snapshot The values from {@link snapshotSkin}.
 */
export function restoreSkin(root: string, snapshot: SkinSnapshot): void {
  for (const { scope, value } of snapshot) {
    if (value === '') unsetSkinAt(root, scope);
    else setSkinAt(root, scope, value);
  }
  cleanRenderCaches(root);
}

/**
 * Remove the skin row saved at one scope, so a scope that was unset before a suite is unset
 * after it. `config:set` with an empty value leaves a NULL row, and core has no delete command.
 *
 * @param root The Magento install.
 * @param scope The scope whose row to remove.
 */
function unsetSkinAt(root: string, { scope, code }: Scope): void {
  const php = `
    require 'app/bootstrap.php';
    $om = Magento\\Framework\\App\\Bootstrap::create(BP, $_SERVER)->getObjectManager();
    [$path, $scope, $code] = array_slice($argv, 1);
    $stores = $om->get(Magento\\Store\\Model\\StoreManagerInterface::class);
    $id = match ($scope) {
      'stores' => $stores->getStore($code)->getId(),
      'websites' => $stores->getWebsite($code)->getId(),
      default => 0,
    };
    $om->get(Magento\\Framework\\App\\Config\\Storage\\WriterInterface::class)->delete($path, $scope, $id);
  `;
  execFileSync('php', ['-r', php, SKIN_PATH, scope, code ?? ''], { cwd: root, stdio: 'pipe' });
}

/**
 * Every base skin the install registers: the theme's own and each installed skin module's,
 * seasonal skins left out since they render on top of their base skin.
 *
 * @param root The Magento install.
 * @returns The skin keys in registry order.
 */
export function baseSkins(root: string): string[] {
  const php = `
    require 'app/bootstrap.php';
    $om = Magento\\Framework\\App\\Bootstrap::create(BP, $_SERVER)->getObjectManager();
    $om->get(Magento\\Framework\\App\\State::class)->setAreaCode('frontend');
    foreach ($om->get(Nebula\\StorefrontCore\\Model\\Skin\\Registry::class)->all() as $skin) {
      if (($skin['kind'] ?? 'base') !== 'seasonal') echo $skin['key'], "\\n";
    }
  `;
  return execFileSync('php', ['-r', php], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
    .split('\n')
    .map((key) => key.trim())
    .filter(Boolean);
}

/**
 * A product page on the store under test that can be added to the cart straight from its page.
 *
 * With an install to ask, Magento names a salable simple product: a crawl cannot see stock,
 * since an out of stock product still renders the add form. Without one, product links are
 * read from the home page and the first category pages it links to, skipping products that
 * ask for options. `STOREFRONT_PDP` overrides both for a shop whose pages list none.
 *
 * @param request The Playwright request context.
 * @param root The Magento install, when the tests can reach it.
 * @returns The product page path, or null when none is found.
 */
export async function findPdp(
  request: import('@playwright/test').APIRequestContext,
  root: string | null = magentoRoot(),
): Promise<string | null> {
  if (process.env.STOREFRONT_PDP) return process.env.STOREFRONT_PDP;
  if (root) return salableProductPath(root);

  const fetched = new Map<string, string>();
  const read = async (path: string): Promise<string> => {
    if (!fetched.has(path)) fetched.set(path, await (await request.get(path, { ignoreHTTPSErrors: true })).text());
    return fetched.get(path)!;
  };
  const linksIn = (html: string): string[] => [
    ...new Set([...html.matchAll(/href="(?:https?:\/\/[^\/"]+)?(\/?[^"#?]+\.html)"/g)].map((m) => '/' + m[1].replace(/^\//, ''))),
  ];
  const orderedByProductLikeness = (links: string[]): string[] =>
    links.sort((a, b) => Number(b.split('/').length === 2) - Number(a.split('/').length === 2) || b.length - a.length);
  const addable = (html: string): boolean =>
    html.includes('product-addtocart-form') && !/name="(?:options|super_attribute|bundle_option|links)[\[\]]/.test(html);

  const homeLinks = orderedByProductLikeness(linksIn(await read('/')));
  const tried = new Set<string>();
  const firstAddable = async (links: string[]): Promise<string | null> => {
    for (const link of links.filter((l) => !tried.has(l)).slice(0, 30)) {
      tried.add(link);
      if (addable(await read(link))) return link;
    }
    return null;
  };

  const fromHome = await firstAddable(homeLinks);
  if (fromHome) return fromHome;
  const listings = homeLinks.filter((l) => !fetched.get(l)?.includes('product-addtocart-form')).slice(0, 6);
  for (const listing of listings) {
    const found = await firstAddable(orderedByProductLikeness(linksIn(await read(listing))));
    if (found) return found;
  }
  return null;
}

/**
 * The path of a salable simple product without required options, as Magento resolves it for the
 * store view under test.
 *
 * @param root The Magento install.
 * @param code The store view, by default the one serving the store under test.
 * @returns The product path, or null when the store has none.
 */
export function salableProductPath(root: string, code: string = storeCodeFor(root)): string | null {
  const script = join(dirname(fileURLToPath(import.meta.url)), '../../dev/find-salable-product.php');
  try {
    return execFileSync('php', [script, root, code], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim() || null;
  } catch {
    return null;
  }
}

/**
 * A config value as the default store view resolves it: store, then website, then default scope.
 *
 * `config:show` at a scope reports only what is saved at exactly that scope, so the inheritance is
 * walked here. An empty value counts as unset, which is how the theme treats one.
 *
 * @param root The Magento install.
 * @param path The config path.
 * @returns The value, or an empty string when no scope sets one.
 */
export function storeConfig(root: string, path: string): string {
  const scopes = [['--scope=stores', '--scope-code=default'], ['--scope=websites', '--scope-code=base'], []];
  for (const scope of scopes) {
    try {
      const value = execFileSync('php', ['bin/magento', 'config:show', ...scope, path], {
        cwd: root,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'ignore'],
      }).trim();
      if (value !== '') return value;
    } catch {
      // Unset at this scope, or no CLI. Try the next one.
    }
  }
  return '';
}
