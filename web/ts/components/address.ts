/**
 * NFT address form component.
 *
 * Country dependent region field, plus the two requirements Magento configures
 * per country: whether a region must be chosen (`general/region/state_required`)
 * and whether the postcode may be blank (the optional-postcode country list).
 * When the selected country has region data, a region_id <select> is shown (and
 * the free text region input disabled, so it does not post); otherwise a free
 * text region input is shown.
 *
 * The JSON island is Magento's region JSON — country code => region entries —
 * with a top-level `config` bag. The region provider puts `regions_required`
 * there; the template adds `optional_postcodes` and `street_lines` so the form
 * has one island rather than a second channel. Region entries arrive as arrays
 * of {id, code, name} from the provider; the older object shape (regionId =>
 * {code, name}) is still read, keyed by its keys, so a host flow feeding the
 * island by hand keeps working.
 */
import { readConfig } from '../util/config';

interface RegionOption {
    id: string;
    name: string;
}

/** The island's top-level `config` bag; every field has a safe default. */
interface AddressFormConfig {
    regions_required: string[];
    optional_postcodes: string[];
    street_lines: number;
}

export interface AddressComponent {
    regions: Record<string, any>;
    config: AddressFormConfig;
    country: string;
    regionId: string;
    init(): void;
    setCountry(code: string): void;
    readonly currentRegions: RegionOption[];
    readonly hasRegions: boolean;
    readonly regionRequired: boolean;
    readonly postcodeRequired: boolean;
}

export default function address(): AlpineComponent<AddressComponent> {
    return {
        regions: {},
        config: { regions_required: [], optional_postcodes: [], street_lines: 2 },
        country: '',
        regionId: '',

        init() {
            const island = readConfig<Record<string, any>>(this.$el, {});
            const { config, ...countries } = island;
            this.regions = countries;
            this.config = { ...this.config, ...(config && typeof config === 'object' ? config : {}) };
            this.regionId = this.$el.dataset.regionId || '';
            const select = this.$root.querySelector<HTMLSelectElement>('select[name="country_id"]');
            if (select) {
                this.country = select.value;
                select.addEventListener('change', () => this.setCountry(select.value));
            }
        },

        setCountry(code) {
            if (code !== this.country) {
                this.country = code;
                this.regionId = '';
            }
        },

        get currentRegions() {
            const data = this.regions[this.country];
            if (!data || typeof data !== 'object') {
                return [];
            }
            // Provider entries carry their own id; the object shape's key IS the id. Falling
            // through to the key for array entries would post the array index as region_id.
            return Object.keys(data)
                .filter((key) => key !== 'config' && data[key] && data[key].name)
                .map((key) => ({ id: String(data[key].id ?? key), name: data[key].name }));
        },

        get hasRegions() {
            return this.currentRegions.length > 0;
        },

        get regionRequired() {
            return this.config.regions_required.includes(this.country);
        },

        get postcodeRequired() {
            return !this.config.optional_postcodes.includes(this.country);
        },
    };
}
