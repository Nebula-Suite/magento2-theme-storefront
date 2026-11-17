/**
 * Address form component: the country-dependent region field, and the two
 * per-country requirements Magento configures. Countries with region data get
 * a region_id select built from Magento's region JSON (whose per-country bags
 * can carry a non-region `config` key); switching country resets the chosen
 * region. The island's top-level `config` bag carries `regions_required`,
 * `optional_postcodes` and `street_lines`; requiredness follows the selected
 * country.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import address from '../../ts/components/address';

const REGIONS = {
    US: {
        '1': { code: 'AL', name: 'Alabama' },
        '12': { code: 'CA', name: 'California' },
        config: { show_all: true },
    },
    NL: {},
};

function make({ regions = REGIONS as Record<string, unknown> | null, country = 'US', regionId = '' } = {}) {
    const root = document.createElement('form');
    const islandHtml = regions === null
        ? ''
        : `<script type="application/json">${JSON.stringify(regions)}</script>`;
    root.innerHTML = `
        <div data-region-host>${islandHtml}</div>
        <select name="country_id">
            <option value="US" ${country === 'US' ? 'selected' : ''}>United States</option>
            <option value="NL" ${country === 'NL' ? 'selected' : ''}>Netherlands</option>
        </select>`;
    document.body.append(root);

    const host = root.querySelector<HTMLElement>('[data-region-host]')!;
    if (regionId) {
        host.dataset.regionId = regionId;
    }
    const component = address() as any;
    component.$el = host;
    component.$root = root;
    component.init();
    return component;
}

const countrySelect = () => document.querySelector<HTMLSelectElement>('select[name="country_id"]')!;

beforeEach(() => {
    document.body.innerHTML = '';
});

describe('init', () => {
    it('reads the current country and the pre-selected region', () => {
        const c = make({ regionId: '12' });
        expect(c.country).toBe('US');
        expect(c.regionId).toBe('12');
    });

    it('tolerates a missing island and a missing country select', () => {
        const host = document.createElement('div');
        document.body.append(host);
        const c = address() as any;
        c.$el = host;
        c.$root = host;
        c.init();
        expect(c.regions).toEqual({});
        expect(c.country).toBe('');
        expect(c.hasRegions).toBe(false);
    });
});

describe('currentRegions', () => {
    it('lists the regions of the selected country, skipping the config key', () => {
        const c = make();
        expect(c.currentRegions).toEqual([
            { id: '1', name: 'Alabama' },
            { id: '12', name: 'California' },
        ]);
        expect(c.hasRegions).toBe(true);
    });

    it('is empty for a country without region data', () => {
        const c = make({ country: 'NL' });
        expect(c.currentRegions).toEqual([]);
        expect(c.hasRegions).toBe(false);
    });

    it('is empty for a country the JSON does not know', () => {
        const c = make();
        c.setCountry('DE');
        expect(c.currentRegions).toEqual([]);
    });

    it('skips region entries without a name', () => {
        const c = make({
            regions: { US: { '1': { code: 'XX' }, '2': { code: 'AL', name: 'Alabama' } } },
        });
        expect(c.currentRegions).toEqual([{ id: '2', name: 'Alabama' }]);
    });
});

describe('the provider array shape', () => {
    it('uses each entry\'s own id, not its array index', () => {
        const c = make({
            regions: {
                config: { regions_required: ['US'] },
                US: [
                    { id: '1', code: 'AL', name: 'Alabama' },
                    { id: '12', code: 'CA', name: 'California' },
                ],
            } as any,
        });
        expect(c.currentRegions).toEqual([
            { id: '1', name: 'Alabama' },
            { id: '12', name: 'California' },
        ]);
    });

    it('keeps the top-level config bag out of the country map', () => {
        const c = make({ regions: { config: { regions_required: [] }, US: [] } as any });
        expect(c.regions.config).toBeUndefined();
        expect(c.currentRegions).toEqual([]);
    });
});

describe('configured requirements', () => {
    const CONFIGURED = {
        config: {
            regions_required: ['US'],
            optional_postcodes: ['HK', 'IE'],
            street_lines: 3,
        },
        ...REGIONS,
    } as any;

    it('requires a region exactly for the countries Magento lists', () => {
        const c = make({ regions: CONFIGURED });
        expect(c.regionRequired).toBe(true);
        c.setCountry('NL');
        expect(c.regionRequired).toBe(false);
    });

    it('lets the postcode be blank for an optional-postcode country', () => {
        const c = make({ regions: CONFIGURED });
        expect(c.postcodeRequired).toBe(true);
        c.setCountry('HK');
        expect(c.postcodeRequired).toBe(false);
    });

    it('exposes the configured street line count', () => {
        const c = make({ regions: CONFIGURED });
        expect(c.config.street_lines).toBe(3);
    });

    it('defaults to safe rules when the island has no config bag', () => {
        const c = make();
        expect(c.regionRequired).toBe(false);
        expect(c.postcodeRequired).toBe(true);
        expect(c.config.street_lines).toBe(2);
    });
});

describe('setCountry', () => {
    it('resets the chosen region when the country changes', () => {
        const c = make({ regionId: '12' });
        c.setCountry('NL');
        expect(c.country).toBe('NL');
        expect(c.regionId).toBe('');
    });

    it('keeps the chosen region when the country stays the same', () => {
        const c = make({ regionId: '12' });
        c.setCountry('US');
        expect(c.regionId).toBe('12');
    });

    it('follows a change event on the country select', () => {
        const c = make({ regionId: '12' });
        countrySelect().value = 'NL';
        countrySelect().dispatchEvent(new Event('change'));
        expect(c.country).toBe('NL');
        expect(c.regionId).toBe('');
    });
});
