import { execFileSync } from "node:child_process";
import { test, expect } from "@playwright/test";
import { cleanRenderCaches, magentoRoot, storeCodeFor } from "../magento";

/**
 * The header shows one logo: the dark one in dark mode when it is set, else the normal one.
 *
 * Store-gated like the other cross-skin suites: it writes the logo settings of the store view under
 * test, uploads two images to pub/media/logo, and puts both back. A run with no Magento CLI skips.
 */

const root = magentoRoot();

const LIGHT = "e2e-header-light.svg";
const DARK = "e2e-header-dark.svg";
const WIDTHS = [390, 1280];
const MODES = ["light", "dark"] as const;

/** The two logo settings, by config path. A null value means the store view has no row. */
type LogoConfig = Record<"design/header/logo_src" | "nebula_storefront/logo/dark_src", string | null>;

let original: LogoConfig | undefined;

/**
 * Run PHP inside the bootstrapped shop, with `$store` set to the store view under test.
 *
 * @param body The PHP statements.
 * @param args Arguments, `$argv[2]` onwards.
 * @returns What the script printed.
 */
function php(body: string, args: string[] = []): string {
  const script = `
    require 'app/bootstrap.php';
    $om = Magento\\Framework\\App\\Bootstrap::create(BP, $_SERVER)->getObjectManager();
    $store = $om->get(Magento\\Store\\Model\\StoreManagerInterface::class)->getStore($argv[1]);
    ${body}
  `;
  return execFileSync("php", ["-r", script, storeCodeFor(root!), ...args], { cwd: root!, encoding: "utf8" });
}

/** @returns The logo rows saved at the store view. */
function readLogos(): LogoConfig {
  return JSON.parse(
    php(`
      $db = $om->get(Magento\\Framework\\App\\ResourceConnection::class);
      $out = [];
      foreach (['design/header/logo_src', 'nebula_storefront/logo/dark_src'] as $path) {
        $select = $db->getConnection()->select()->from($db->getTableName('core_config_data'), ['value'])
          ->where('scope = ?', 'stores')->where('scope_id = ?', $store->getId())->where('path = ?', $path);
        $value = $db->getConnection()->fetchOne($select);
        $out[$path] = $value === false ? null : $value;
      }
      echo json_encode($out);
    `),
  ) as LogoConfig;
}

/**
 * Save the logo rows at the store view and drop the render caches.
 *
 * @param logos The values; null removes the row.
 */
function writeLogos(logos: LogoConfig): void {
  php(
    `
      $writer = $om->get(Magento\\Framework\\App\\Config\\Storage\\WriterInterface::class);
      foreach (json_decode($argv[2], true) as $path => $value) {
        $value === null
          ? $writer->delete($path, 'stores', $store->getId())
          : $writer->save($path, $value, 'stores', $store->getId());
      }
    `,
    [JSON.stringify(logos)],
  );
  cleanRenderCaches(root!);
}

test.describe("Header logo", () => {
  test.skip(root === null, "no Magento install around this checkout; set MAGENTO_ROOT");

  test.beforeAll(() => {
    original = readLogos();
    php(
      `
        $media = $om->get(Magento\\Framework\\Filesystem::class)->getDirectoryWrite('media');
        foreach (array_slice($argv, 2) as $file) {
          $media->writeFile('logo/' . $file, '<svg xmlns="http://www.w3.org/2000/svg" width="120" height="40"><rect width="120" height="40" fill="#777"/></svg>');
        }
      `,
      [LIGHT, DARK],
    );
  });

  test.afterAll(() => {
    if (!original) return;
    writeLogos(original);
    php(
      `
        $media = $om->get(Magento\\Framework\\Filesystem::class)->getDirectoryWrite('media');
        foreach (array_slice($argv, 2) as $file) $media->delete('logo/' . $file);
      `,
      [LIGHT, DARK],
    );
  });

  for (const hasDark of [true, false]) {
    test(hasDark ? "with a separate dark logo" : "with only a normal logo", async ({ page }) => {
      writeLogos({ "design/header/logo_src": LIGHT, "nebula_storefront/logo/dark_src": hasDark ? DARK : null });
      for (const width of WIDTHS) {
        for (const mode of MODES) {
          await page.setViewportSize({ width, height: 800 });
          // The shopper's stored choice, which wins over the configured colour mode.
          await page.addInitScript((value) => localStorage.setItem("nft-color-mode", value), mode);
          await page.goto("/", { waitUntil: "load" });
          await expect(page.locator("html")).toHaveClass(mode === "dark" ? /\bdark\b/ : /^(?!.*\bdark\b)/);

          const shown = await page
            .locator(".page-header img[src*='e2e-header-']")
            .evaluateAll((imgs) =>
              imgs.filter((img) => img.getClientRects().length > 0).map((img) => img.getAttribute("src")!.split("/").pop()),
            );
          expect(shown, `${mode} at ${width}px`).toEqual([hasDark && mode === "dark" ? DARK : LIGHT]);
        }
      }
    });
  }
});
