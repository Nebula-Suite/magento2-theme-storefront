<?php

declare(strict_types=1);

namespace Nebula\ThemeFrontendNft\Test\Unit;

use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

/**
 * Every package that ships nl_NL.csv ships de_DE.csv and pl_PL.csv with the same keys.
 *
 * nl_NL is the reference: a German or Polish storefront prints the English source string for any
 * key the locale file lacks. A key the reference does not have is dead weight, an empty value
 * prints nothing, and a changed placeholder or tag breaks the message at render time.
 */
final class TranslationParityTest extends TestCase
{
    private const PACKAGES = __DIR__ . '/../../..';

    private const REFERENCE = 'nl_NL';

    private const LOCALES = ['de_DE', 'pl_PL'];

    /**
     * @return array<string, array{string, string}>
     */
    public static function packageLocales(): array
    {
        $cases = [];
        foreach (glob(self::PACKAGES . '/*/i18n/' . self::REFERENCE . '.csv') ?: [] as $reference) {
            $package = basename(dirname($reference, 2));
            foreach (self::LOCALES as $locale) {
                $cases["$package $locale"] = [$package, $locale];
            }
        }

        return $cases;
    }

    public function testThePackagesAreFound(): void
    {
        $this->assertNotSame([], self::packageLocales());
    }

    #[DataProvider('packageLocales')]
    public function testLocaleHasExactlyTheReferenceKeys(string $package, string $locale): void
    {
        $reference = array_keys($this->rows($package, self::REFERENCE));
        $actual = array_keys($this->rows($package, $locale));

        $this->assertSame([], array_values(array_diff($reference, $actual)), "$package $locale lacks keys of " . self::REFERENCE);
        $this->assertSame([], array_values(array_diff($actual, $reference)), "$package $locale has keys the source does not");
    }

    #[DataProvider('packageLocales')]
    public function testNoValueIsEmpty(string $package, string $locale): void
    {
        $empty = array_keys(array_filter($this->rows($package, $locale), static fn (string $value): bool => trim($value) === ''));

        $this->assertSame([], $empty, "$package $locale has empty values");
    }

    #[DataProvider('packageLocales')]
    public function testPlaceholdersAndMarkupSurviveTranslation(string $package, string $locale): void
    {
        $translations = $this->rows($package, $locale);
        $broken = [];
        foreach ($this->rows($package, self::REFERENCE) as $source => $_) {
            if (isset($translations[$source]) && $this->tokens($source) !== $this->tokens($translations[$source])) {
                $broken[] = $source;
            }
        }

        $this->assertSame([], $broken, "$package $locale changes placeholders or markup");
    }

    /**
     * @return list<string>
     */
    private function tokens(string $text): array
    {
        preg_match_all('/%\d|\{\{.*?\}\}|<[^>]*>/s', $text, $matches);
        $tokens = $matches[0];
        sort($tokens);

        return $tokens;
    }

    /**
     * @return array<string, string>
     */
    private function rows(string $package, string $locale): array
    {
        $handle = fopen(self::PACKAGES . "/$package/i18n/$locale.csv", 'rb');
        $this->assertNotFalse($handle, "$package lacks $locale.csv");
        $rows = [];
        while (($row = fgetcsv($handle, 0, ',', '"', '')) !== false) {
            $this->assertCount(2, $row, "$package $locale row is not source,translation");
            $rows[$row[0]] = $row[1];
        }
        fclose($handle);

        return $rows;
    }
}
