/**
 * formatPrice mirrors Magento's client-side price formatting: precision,
 * group/decimal symbols and the currency wrapper pattern.
 */
import { describe, expect, it } from 'vitest';
import { formatPrice } from '../../ts/util/price';

describe('formatPrice', () => {
    it('formats with the defaults (2 decimals, no grouping, bare number)', () => {
        expect(formatPrice(1234.5)).toBe('1234.50');
    });

    it('applies group and decimal symbols from the price format', () => {
        expect(
            formatPrice(1234567.891, {
                requiredPrecision: 2,
                decimalSymbol: ',',
                groupSymbol: '.',
                groupLength: 3,
            })
        ).toBe('1.234.567,89');
    });

    it('wraps the number in the currency pattern', () => {
        expect(formatPrice(19.99, {}, '$%s')).toBe('$19.99');
    });

    it('prefers the explicit currency format over the price-format pattern', () => {
        expect(formatPrice(5, { pattern: '%s zł' }, '€%s')).toBe('€5.00');
    });

    it('rounds to the required precision', () => {
        expect(formatPrice(0.005, { requiredPrecision: 2 })).toBe('0.01');
    });

    it('drops the decimal part at precision 0', () => {
        expect(formatPrice(1234.56, { requiredPrecision: 0, groupSymbol: ',' })).toBe('1,235');
    });
});
