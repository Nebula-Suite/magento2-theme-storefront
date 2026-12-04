<?php

declare(strict_types=1);

namespace Nebula\ThemeFrontendNft\Test\Unit;

use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

/**
 * Every string the header, search, cart and menu templates print has a row in each shipped locale.
 *
 * Without a row the string prints in English on a Dutch, German or French shop, and the shop has
 * to carry the translation in a child theme csv (#1057, #1038). The locale list is the files in
 * `i18n/`; a new template string fails here until all of them have it.
 */
final class LocaleCoverageTest extends TestCase
{
    private const THEME = __DIR__ . '/../..';

    private const LOCALES = ['nl_NL', 'de_DE', 'fr_FR', 'pl_PL'];

    private const ACCOUNT_STRINGS = [
        'Hello, %1!',
        'State / Province',
        'Zip / Postal Code',
        'Changing your email address or your password needs your current password.',
        "You're signed out. Thanks for shopping with us.",
    ];

    public function testTheShippedLocalesAreTheDecidedOnes(): void
    {
        $shipped = array_map(
            static fn (string $file): string => basename($file, '.csv'),
            glob(self::THEME . '/i18n/*.csv') ?: []
        );
        sort($shipped);
        $expected = self::LOCALES;
        sort($expected);

        $this->assertSame($expected, $shipped);
    }

    /**
     * @return array<string, array{string}>
     */
    public static function locales(): array
    {
        return array_combine(self::LOCALES, array_map(static fn (string $l): array => [$l], self::LOCALES));
    }

    #[DataProvider('locales')]
    public function testEveryTemplateStringIsTranslated(string $locale): void
    {
        $rows = $this->rows($locale);
        $missing = array_values(array_filter(
            array_merge($this->templateStrings(), self::ACCOUNT_STRINGS),
            static fn (string $string): bool => !isset($rows[$string])
        ));

        $this->assertSame([], $missing, "$locale lacks translations for these strings");
    }

    #[DataProvider('locales')]
    public function testNoRowIsLeftUntranslated(string $locale): void
    {
        $untouched = array_keys(array_filter($this->rows($locale), static fn (string $t, string $k): bool => $t === '' || ($t === $k && strlen($k) > 12), ARRAY_FILTER_USE_BOTH));

        $this->assertSame([], $untouched, "$locale has empty or copied rows");
    }

    #[DataProvider('locales')]
    public function testPlaceholdersSurviveTranslation(string $locale): void
    {
        $broken = [];
        foreach ($this->rows($locale) as $source => $translation) {
            preg_match_all('/%\d/', $source, $a);
            preg_match_all('/%\d/', $translation, $b);
            if ($a[0] !== $b[0]) {
                $broken[] = $source;
            }
        }

        $this->assertSame([], $broken, "$locale rows change their placeholders");
    }

    /**
     * @return list<string>
     */
    private function templateStrings(): array
    {
        $files = array_merge(
            glob(self::THEME . '/Magento_Theme/templates/partials/header-*.phtml') ?: [],
            glob(self::THEME . '/Magento_Theme/templates/partials/menu-*.phtml') ?: [],
            glob(self::THEME . '/Magento_Theme/templates/variants/header/*.phtml') ?: [],
            glob(self::THEME . '/Magento_Theme/templates/variants/menu/*.phtml') ?: [],
            [
                self::THEME . '/Magento_Theme/templates/partials/logo.phtml',
                self::THEME . '/Magento_Theme/templates/html/notices.phtml',
                self::THEME . '/Siteation_StoreInfoUsps/templates/header-usps.phtml',
            ]
        );
        $this->assertNotSame([], $files);

        $strings = [];
        foreach ($files as $file) {
            preg_match_all('/__\(\s*(\'(?:[^\'\\\\]|\\\\.)*\'|"(?:[^"\\\\]|\\\\.)*")/', (string) file_get_contents($file), $m);
            foreach ($m[1] as $literal) {
                $strings[] = stripcslashes(substr($literal, 1, -1));
            }
        }

        return array_values(array_unique($strings));
    }

    /**
     * @return array<string, string>
     */
    private function rows(string $locale): array
    {
        $handle = fopen(self::THEME . "/i18n/$locale.csv", 'rb');
        $this->assertNotFalse($handle);
        $rows = [];
        while (($row = fgetcsv($handle, 0, ',', '"', '')) !== false) {
            $this->assertCount(2, $row, "$locale row is not source,translation");
            $rows[$row[0]] = $row[1];
        }
        fclose($handle);

        return $rows;
    }
}
