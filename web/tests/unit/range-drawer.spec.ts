/**
 * The range slider inside the drawer's filter form (Siteation/nebula-frontend#892): a plain
 * div[data-nft-range]. In Apply button mode (owner decision D1) a release or the range's own Apply
 * waits for, or goes with, the pending ticks; in Instant mode it applies at once on the drawer's URL.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import initFilters from '../../ts/components/filters';
import initRangeFilter from '../../ts/components/range-filter';

const page = (mode: string): string => `
    <div data-nft-filters-bar><button>Filter</button></div>
    <nav data-nft-filters data-nft-partial data-apply-desktop="instant" data-apply-mobile="${mode}">
        <div data-nft-chips></div>
        <form id="nft-filters-form" data-nft-filter-form action="/shop.html">
            <fieldset data-nft-filter-group="color">
                <input type="hidden" name="find_filter[color][]" value="">
                ${['49', '52'].map((v) => `<input type="checkbox" id="color-${v}" name="find_filter[color][]" value="${v}">`).join('')}
            </fieldset>
            <div data-nft-range data-var="price" data-url="/shop.html?size=3" data-decimals="0" data-rate="1"
                 data-locale="en-US" data-currency="USD" data-open-top>
                <div data-nft-range-slider hidden>
                    <output data-nft-range-output></output>
                    <input type="range" data-nft-range-handle="min" min="10" max="200" step="1" value="10">
                    <input type="range" data-nft-range-handle="max" min="10" max="200" step="1" value="200">
                </div>
                <input type="number" data-nft-range-field="min" name="find_range[price][min]" value="">
                <input type="number" data-nft-range-field="max" name="find_range[price][max]" value="">
                <button type="submit" id="range-apply">Apply</button>
            </div>
        </form>
        <button type="submit" form="nft-filters-form" id="apply" data-nft-filters-apply data-count="12">Show 12 products</button>
    </nav>
    <div data-nft-products><ol><li>12</li></ol></div>`;

const $ = <T extends HTMLElement>(selector: string): T => document.querySelector<T>(selector)!;

const respond = (): void => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
        ok: true, status: 200, url: '', text: () => Promise.resolve(page('button')),
    }));
};

const fetched = (): string[] => vi.mocked(fetch).mock.calls.map(([url]) => new URL(url as string).search);

const tick = (value: string): void => {
    const box = $<HTMLInputElement>(`#color-${value}`);
    box.checked = true;
    box.dispatchEvent(new Event('change', { bubbles: true }));
};

/** Move a handle; `release` also fires the change a pointer release gives. */
const slide = (side: 'min' | 'max', value: string, release = true): void => {
    const handle = $<HTMLInputElement>(`[data-nft-range-handle="${side}"]`);
    handle.value = value;
    handle.dispatchEvent(new Event('input', { bubbles: true }));
    if (release) {
        handle.dispatchEvent(new Event('change', { bubbles: true }));
    }
};

const submitRange = (): SubmitEvent => {
    const event = new SubmitEvent('submit', { bubbles: true, cancelable: true, submitter: $('#range-apply') });
    $('form').dispatchEvent(event);
    return event;
};

const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

beforeAll(() => {
    // Once per file: both modules delegate their listeners on the document.
    document.body.innerHTML = page('button');
    initFilters();
    initRangeFilter();
});

beforeEach(() => {
    vi.useRealTimers();
    history.replaceState(null, '', '/shop.html?size=3');
    respond();
});

afterEach(() => {
    vi.unstubAllGlobals();
});

describe('apply button mode', () => {
    it('stages a handle release with the pending ticks instead of applying it', async () => {
        vi.useFakeTimers();
        document.body.innerHTML = page('button');
        tick('49');
        slide('min', '30');
        expect($('[data-nft-filters]').hasAttribute('data-nft-pending')).toBe(true);
        await vi.advanceTimersByTimeAsync(1000);
        expect(fetched()).toEqual(['?size=3&color=49&price=30-']);
        expect(location.search).toBe('?size=3');
    });

    it('applies the range and the ticks together from the range\'s own Apply', async () => {
        document.body.innerHTML = page('button');
        slide('max', '90', false);
        tick('52');
        const event = submitRange();
        await settle();
        await settle();
        expect(event.defaultPrevented).toBe(true);
        expect(fetched().at(-1)).toBe('?size=3&color=52&price=-90');
        expect(location.search).toBe('?size=3&color=52&price=-90');
    });
});

describe('instant mode', () => {
    it('applies a handle release at once on the drawer\'s URL', async () => {
        vi.useFakeTimers();
        history.replaceState(null, '', '/shop.html?size=3&p=2');
        document.body.innerHTML = page('instant');
        slide('min', '30');
        await vi.advanceTimersByTimeAsync(500);
        expect(fetched()).toEqual(['?size=3&price=30-']);
    });

    it('takes the range\'s Apply in the capture phase, so the drawer submit never runs', async () => {
        document.body.innerHTML = page('instant');
        slide('max', '90', false);
        const event = submitRange();
        await settle();
        expect(event.defaultPrevented).toBe(true);
        expect(fetched()).toEqual(['?size=3&price=-90']);
    });
});
