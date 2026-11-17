/**
 * Range filter slider (Siteation/nebula-frontend#780): the handles and fields stay in step, and
 * the applied link is Find's canonical `<var>=from-to` with an open side at the track's end.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import initRangeFilter, { enhance, rangeUrl } from '../../ts/components/range-filter';

const form = (attrs: string, from = '', to = ''): string => `
    <nav data-nft-filters>
        <form data-nft-range data-var="price" data-url="/shop.html?color=49" data-decimals="0"
              data-rate="1" data-locale="en-US" ${attrs}>
            <div data-nft-range-slider hidden>
                <output data-nft-range-output></output>
                <input type="range" data-nft-range-handle="min" min="10" max="200" step="1" value="${from || 10}">
                <input type="range" data-nft-range-handle="max" min="10" max="200" step="1" value="${to || 200}">
            </div>
            <input type="number" data-nft-range-field="min" value="${from}">
            <input type="number" data-nft-range-field="max" value="${to}">
            <button type="submit">Apply</button>
        </form>
    </nav>`;

const price = 'data-currency="USD" data-open-top';

const $ = <T extends HTMLElement>(selector: string): T => document.querySelector<T>(selector)!;

const fill = (side: 'min' | 'max', value: string): void => {
    $<HTMLInputElement>(`[data-nft-range-field="${side}"]`).value = value;
};

const slide = (side: 'min' | 'max', value: string): HTMLInputElement => {
    const handle = $<HTMLInputElement>(`[data-nft-range-handle="${side}"]`);
    handle.value = value;
    handle.dispatchEvent(new Event('input', { bubbles: true }));
    return handle;
};

const query = (url: string): string => new URL(url).search;

beforeEach(() => {
    history.replaceState(null, '', '/shop.html');
});

afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    document.body.innerHTML = '';
});

describe('rangeUrl', () => {
    it('writes both sides inside the track', () => {
        document.body.innerHTML = form(price, '20', '80');
        expect(query(rangeUrl($('form')))).toBe('?color=49&price=20-80');
    });

    it('leaves a price open at the top of the track, as core ends a price just below its top', () => {
        document.body.innerHTML = form(price, '20', '200');
        expect(query(rangeUrl($('form')))).toBe('?color=49&price=20-');
    });

    it('keeps the max of a decimal attribute, which core cannot read open', () => {
        document.body.innerHTML = form('', '20', '');
        expect(query(rangeUrl($('form')))).toBe('?color=49&price=20-200');
    });

    it('drops the filter when both sides are at the ends', () => {
        document.body.innerHTML = form(price, '10', '');
        expect(query(rangeUrl($('form')))).toBe('?color=49');
    });

    it('swaps reversed sides and divides by the currency rate', () => {
        document.body.innerHTML = form(price, '100', '40');
        $('form').dataset.rate = '2';
        expect(query(rangeUrl($('form')))).toBe('?color=49&price=20-50');
    });

    it('keeps decimals in the shortest form', () => {
        document.body.innerHTML = form(price);
        fill('min', '12.50');
        expect(query(rangeUrl($('form')))).toBe('?color=49&price=12.5-');
    });
});

describe('slider', () => {
    it('shows the handles and paints the fill and readout', () => {
        document.body.innerHTML = form(price, '20', '80');
        enhance();
        expect($('[data-nft-range-slider]').hidden).toBe(false);
        expect($('form').style.getPropertyValue('--nft-range-from')).toMatch(/^5\.26/);
        expect($('[data-nft-range-handle="max"]').getAttribute('aria-valuetext')).toBe('$80');
        expect($('[data-nft-range-output]').textContent).toBe('$20 – $80');
    });

    it('moves the fields with the handles and never lets them cross', () => {
        document.body.innerHTML = form(price, '50', '80');
        initRangeFilter();
        slide('min', '120');
        expect($<HTMLInputElement>('[data-nft-range-handle="min"]').value).toBe('80');
        expect($<HTMLInputElement>('[data-nft-range-field="min"]').value).toBe('80');
        slide('max', '200');
        expect($<HTMLInputElement>('[data-nft-range-field="max"]').value).toBe('');
    });

    it('moves a handle when a field is typed in', () => {
        document.body.innerHTML = form(price);
        initRangeFilter();
        const input = $<HTMLInputElement>('[data-nft-range-field="max"]');
        input.value = '150';
        input.dispatchEvent(new Event('input', { bubbles: true }));
        expect($<HTMLInputElement>('[data-nft-range-handle="max"]').value).toBe('150');
    });

    it('applies the link after the handle is released, once a burst of steps settles', () => {
        vi.useFakeTimers();
        const assign = vi.fn();
        vi.stubGlobal('location', { ...window.location, href: window.location.href, assign });
        document.body.innerHTML = form(price);
        initRangeFilter();
        slide('min', '30').dispatchEvent(new Event('change', { bubbles: true }));
        slide('min', '31').dispatchEvent(new Event('change', { bubbles: true }));
        vi.advanceTimersByTime(499);
        expect(assign).not.toHaveBeenCalled();
        vi.advanceTimersByTime(1);
        expect(assign).toHaveBeenCalledTimes(1);
        expect(query(assign.mock.calls[0][0] as string)).toBe('?color=49&price=31-');
    });

    it('applies the fields on submit instead of posting the form', () => {
        const assign = vi.fn();
        vi.stubGlobal('location', { ...window.location, href: window.location.href, assign });
        document.body.innerHTML = form(price);
        initRangeFilter();
        fill('max', '90');
        const event = new SubmitEvent('submit', { bubbles: true, cancelable: true });
        $('form').dispatchEvent(event);
        expect(event.defaultPrevented).toBe(true);
        expect(query(assign.mock.calls[0][0] as string)).toBe('?color=49&price=-90');
    });
});
