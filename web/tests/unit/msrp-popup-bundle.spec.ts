/**
 * The MSRP popup dialog registers nftMsrpPopup through the catalog bundle, so the
 * template must request that bundle itself: an empty category renders no card list
 * that would otherwise pull it in.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const template = readFileSync(resolve(__dirname, '../../../Magento_Msrp/templates/popup.phtml'), 'utf8');
const catalog = readFileSync(resolve(__dirname, '../../ts/catalog.ts'), 'utf8');

describe('MSRP popup template', () => {
    it('registers nftMsrpPopup in the catalog bundle', () => {
        expect(catalog).toContain("Alpine.data('nftMsrpPopup'");
    });

    it('requests the catalog bundle itself', () => {
        expect(template).toContain("moduleScript('ts/catalog.ts')");
    });
});
