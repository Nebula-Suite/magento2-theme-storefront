/**
 * Filter form controls and Apply mode (Siteation/nebula-frontend#892): ticks build Find's
 * canonical URL, apply at once in Instant mode, and in Apply button mode wait for the button
 * while a debounced preview refreshes the counts, the chips and "Show N products".
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import initFilters, { formUrl } from '../../ts/components/filters';

interface Page {
    count: number;
    mode?: string;
    checked?: string[];
    counts?: Record<string, number>;
    chips?: string[];
    cap?: number;
}

const box = (value: string, { checked = [], counts = {} }: Page): string => {
    const n = counts[value] ?? 5;
    return `<li><label class="nft-filter-option">
        <input type="checkbox" id="color-${value}" name="find_filter[color][]" value="${value}"
            aria-label="C${value}, ${n} products" data-zero-label="C${value}, 0 products"
            ${checked.includes(value) ? 'checked' : ''}${n > 0 || checked.includes(value) ? '' : ' aria-disabled="true"'}>
        <span data-nft-label>C${value}</span>
        <span aria-hidden="true" data-nft-count>${n}</span>
    </label></li>`;
};

const page = (spec: Page): string => `
    <div data-nft-filters-bar><button>Filter</button></div>
    <nav id="nft-filters" data-nft-filters data-nft-partial data-apply-desktop="instant" data-apply-mobile="${spec.mode ?? 'button'}">
        <h2>Filter</h2>
        <div data-nft-chips>${(spec.chips ?? []).map((v) => `<ul><li><a id="chip-${v}" href="/shop.html?chip=${v}" data-var="color" data-value="${v}">C${v}</a></li></ul>`).join('')}</div>
        <form id="nft-filters-form" data-nft-filter-form action="/shop.html">
            <details open><summary>Colour<span data-nft-selected data-label="Selected (%1)"></span></summary>
                <fieldset data-nft-filter-group="color"${spec.cap ? ` data-max-selected="${spec.cap}"` : ''}>
                    <input type="hidden" name="find_filter[color][]" value="">
                    <a id="clear-color" href="/shop.html?q=red+shirt" data-nft-clear aria-label="Clear Colour">Clear</a>
                    ${spec.cap ? `<p class="nft-filter-cap" id="nft-filter-cap-color" hidden>Up to ${spec.cap} at a time.</p>` : ''}
                    <ul>${['49', '52', '7'].map((v) => box(v, spec)).join('')}</ul>
                </fieldset>
            </details>
        </form>
        <div class="nft-filters-apply">
            <button type="submit" form="nft-filters-form" id="apply" data-nft-filters-apply data-count="${spec.count}"
                data-empty="No products match" data-undo="Undo last">Show ${spec.count} products</button>
        </div>
    </nav>
    <div data-nft-products><ol><li>count ${spec.count}</li></ol></div>`;

const respond = (...bodies: string[]): void => {
    const fn = vi.fn();
    bodies.forEach((body) => fn.mockResolvedValueOnce({ ok: true, status: 200, url: '', text: () => Promise.resolve(body) }));
    vi.stubGlobal('fetch', fn);
};

const tick = (value: string, checked = true): HTMLInputElement => {
    const input = document.getElementById(`color-${value}`) as HTMLInputElement;
    input.checked = checked;
    input.dispatchEvent(new Event('change', { bubbles: true }));
    return input;
};

const submit = (): void => {
    const form = document.querySelector('form')!;
    form.dispatchEvent(new SubmitEvent('submit', { bubbles: true, cancelable: true, submitter: document.getElementById('apply') }));
};

const form = (): HTMLFormElement => document.querySelector('form')!;
const label = (): string => document.getElementById('apply')!.textContent!.trim();
const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

beforeAll(() => {
    // Once per file: the listeners are delegated on the document.
    document.body.innerHTML = page({ count: 12 });
    initFilters();
});

beforeEach(() => {
    vi.useRealTimers();
    history.replaceState(null, '', '/shop.html?q=red+shirt&p=3');
    document.body.innerHTML = page({ count: 12 });
});

afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
});

describe('formUrl', () => {
    it('writes ticks the way FilterState does: ascending, deduplicated, page var dropped', () => {
        tick('52');
        tick('7');
        expect(formUrl(form())).toBe(`${location.origin}/shop.html?q=red+shirt&color=7%2C52`);
    });

    it('rewrites only a group that changes, and drops one with nothing ticked', () => {
        history.replaceState(null, '', '/shop.html?color=52,49&size=3');
        document.body.innerHTML = page({ count: 12, checked: ['49', '52'] });
        // Same selection, written differently: the value is left as it is (re-encoded, as the
        // server's URL builder re-encodes the whole query).
        expect(formUrl(form())).toBe(`${location.origin}/shop.html?color=52%2C49&size=3`);
        (document.getElementById('color-49') as HTMLInputElement).checked = false;
        (document.getElementById('color-52') as HTMLInputElement).checked = false;
        expect(formUrl(form())).toBe(`${location.origin}/shop.html?size=3`);
    });
});

describe('instant mode', () => {
    it('reloads in place on a tick and gives focus back to the same box', async () => {
        document.body.innerHTML = page({ count: 12, mode: 'instant' });
        respond(page({ count: 4, mode: 'instant', checked: ['49'] }));
        const input = tick('49');
        input.focus();
        await settle();
        await settle();
        expect(vi.mocked(fetch).mock.calls[0][0]).toBe(`${location.origin}/shop.html?q=red+shirt&color=49`);
        expect(location.search).toBe('?q=red+shirt&color=49');
        expect(document.activeElement?.id).toBe('color-49');
    });
});

describe('apply button mode', () => {
    it('holds the tick, then previews once after the pause and shows the new counts and label', async () => {
        vi.useFakeTimers();
        respond(page({ count: 4, checked: ['49', '52'], counts: { 7: 0 }, chips: ['49', '52'] }));
        tick('49');
        tick('52');
        expect(fetch).not.toHaveBeenCalled();
        expect(document.querySelector('[data-nft-pending]')).not.toBeNull();
        await vi.advanceTimersByTimeAsync(300);
        expect(fetch).toHaveBeenCalledTimes(1);
        expect(vi.mocked(fetch).mock.calls[0][0]).toBe(`${location.origin}/shop.html?q=red+shirt&color=49%2C52`);
        expect(label()).toBe('Show 4 products');
        expect(document.querySelector('[role="status"]')?.textContent).toBe('Show 4 products');
        const seven = document.getElementById('color-7')!;
        expect(seven.getAttribute('aria-disabled')).toBe('true');
        expect(seven.closest('label')?.querySelector('[data-nft-count]')?.textContent).toBe('0');
        expect(seven.getAttribute('aria-label')).toBe('C7, 0 products');
        expect(document.querySelectorAll('[data-nft-chips] a')).toHaveLength(2);
        // Nothing applied yet.
        expect(location.search).toBe('?q=red+shirt&p=3');
        expect(document.querySelector('[data-nft-products]')!.textContent).toContain('count 12');
    });

    it('reads an option the preview leaves out as empty', async () => {
        vi.useFakeTimers();
        respond(page({ count: 4, checked: ['49'] }).replace(/<li><label[^]*?value="52"[^]*?<\/li>/, ''));
        tick('49');
        await vi.advanceTimersByTimeAsync(300);
        const fiftyTwo = document.getElementById('color-52')!;
        expect(fiftyTwo.getAttribute('aria-disabled')).toBe('true');
        expect(fiftyTwo.closest('label')?.querySelector('[data-nft-count]')?.textContent).toBe('0');
        expect(fiftyTwo.getAttribute('aria-label')).toBe('C52, 0 products');
    });

    it('applies the preview it already has without fetching again', async () => {
        vi.useFakeTimers();
        respond(page({ count: 4, checked: ['49'] }));
        tick('49');
        await vi.advanceTimersByTimeAsync(300);
        submit();
        await vi.advanceTimersByTimeAsync(0);
        expect(fetch).toHaveBeenCalledTimes(1);
        expect(location.search).toBe('?q=red+shirt&color=49');
        expect(document.querySelector('[data-nft-products]')!.textContent).toContain('count 4');
        expect(document.querySelector('[data-nft-pending]')).toBeNull();
    });

    it('fetches on Apply when the preview has not arrived, and cancels the stale preview', async () => {
        vi.useFakeTimers();
        respond(page({ count: 4, checked: ['49'] }));
        tick('49');
        submit();
        await vi.advanceTimersByTimeAsync(400);
        expect(fetch).toHaveBeenCalledTimes(1);
        expect(location.search).toBe('?q=red+shirt&color=49');
    });

    it('says so when the ticks match nothing', async () => {
        vi.useFakeTimers();
        respond(page({ count: 0, checked: ['7'] }));
        tick('7');
        await vi.advanceTimersByTimeAsync(300);
        expect(label()).toBe('No products match');
    });

    it('disables Apply when nothing matches, and Undo last restores the previous count', async () => {
        vi.useFakeTimers();
        respond(page({ count: 4, checked: ['49'] }), page({ count: 0, checked: ['49', '7'] }), page({ count: 4, checked: ['49'] }));
        tick('49');
        await vi.advanceTimersByTimeAsync(300);
        tick('7');
        await vi.advanceTimersByTimeAsync(300);
        const apply = document.getElementById('apply')!;
        expect(label()).toBe('No products match');
        expect(apply.getAttribute('aria-disabled')).toBe('true');
        // Pressing the disabled button neither applies nor navigates.
        submit();
        await vi.advanceTimersByTimeAsync(0);
        expect(fetch).toHaveBeenCalledTimes(2);
        expect(location.search).toBe('?q=red+shirt&p=3');
        const undo = document.querySelector<HTMLElement>('[data-nft-undo]')!;
        expect(undo.textContent).toBe('Undo last');
        undo.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 }));
        expect((document.getElementById('color-7') as HTMLInputElement).checked).toBe(false);
        expect((document.getElementById('color-49') as HTMLInputElement).checked).toBe(true);
        await vi.advanceTimersByTimeAsync(300);
        expect(label()).toBe('Show 4 products');
        expect(apply.hasAttribute('aria-disabled')).toBe(false);
        expect(document.querySelector('[data-nft-undo]')).toBeNull();
    });

    it('lets a pending chip untick its box instead of navigating', async () => {
        vi.useFakeTimers();
        document.body.innerHTML = page({ count: 4, checked: ['49'], chips: ['49'] });
        history.replaceState(null, '', '/shop.html?color=49');
        respond(page({ count: 12 }));
        const event = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 });
        document.getElementById('chip-49')!.dispatchEvent(event);
        expect(event.defaultPrevented).toBe(true);
        expect((document.getElementById('color-49') as HTMLInputElement).checked).toBe(false);
        await vi.advanceTimersByTimeAsync(300);
        expect(vi.mocked(fetch).mock.calls[0][0]).toBe(`${location.origin}/shop.html`);
        expect(location.search).toBe('?color=49');
    });
});

describe('per-group Clear (Siteation/nebula-frontend#894)', () => {
    const clickClear = (): MouseEvent => {
        const event = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 });
        document.getElementById('clear-color')!.dispatchEvent(event);
        return event;
    };

    it('in Apply button mode unticks the group and previews, without navigating', async () => {
        vi.useFakeTimers();
        document.body.innerHTML = page({ count: 4, checked: ['49', '52'] });
        history.replaceState(null, '', '/shop.html?color=49,52&size=3');
        respond(page({ count: 12 }));
        expect(clickClear().defaultPrevented).toBe(true);
        expect(Array.from(document.querySelectorAll<HTMLInputElement>('input:checked'))).toHaveLength(0);
        await vi.advanceTimersByTimeAsync(300);
        expect(vi.mocked(fetch).mock.calls[0][0]).toBe(`${location.origin}/shop.html?size=3`);
        expect(location.search).toBe('?color=49,52&size=3');
    });

    it('in Instant mode reloads in place from the link', async () => {
        document.body.innerHTML = page({ count: 4, mode: 'instant', checked: ['49'] });
        respond(page({ count: 12, mode: 'instant' }));
        // The link's own URL is the server's: the filter dropped, everything else kept.
        expect(clickClear().defaultPrevented).toBe(true);
        await settle();
        await settle();
        expect(vi.mocked(fetch).mock.calls[0][0]).toBe(`${location.origin}/shop.html?q=red+shirt`);
    });
});

describe('empty options and restored pages', () => {
    it('keeps an option without products from being ticked', () => {
        document.body.innerHTML = page({ count: 12, counts: { 7: 0 } });
        const event = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 });
        const seven = document.getElementById('color-7') as HTMLInputElement;
        seven.dispatchEvent(event);
        expect(event.defaultPrevented).toBe(true);
        expect(seven.checked).toBe(false);
    });

    it('reloads the drawer for the URL when the back-forward cache restores unapplied ticks', async () => {
        respond(page({ count: 12 }));
        (document.getElementById('color-49') as HTMLInputElement).checked = true;
        window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
        expect((document.getElementById('color-49') as HTMLInputElement).checked).toBe(false);
        await settle();
        expect(vi.mocked(fetch).mock.calls[0][0]).toBe(location.href);
    });
});

describe('Selected count on the group title', () => {
    const count = (): string => document.querySelector('[data-nft-selected]')!.textContent!;

    it('follows the ticks, and is empty when none are ticked', () => {
        expect(count()).toBe('');
        tick('52');
        tick('7');
        expect(count()).toBe('Selected (2)');
        tick('52', false);
        expect(count()).toBe('Selected (1)');
        tick('7', false);
        expect(count()).toBe('');
    });
});

describe('value cap in apply button mode (Siteation/nebula-frontend#896)', () => {
    const capped = (): string[] => ['49', '52', '7'].filter((v) => (document.getElementById(`color-${v}`) as HTMLInputElement).disabled);
    const hint = (): HTMLElement => document.getElementById('nft-filter-cap-color')!;

    beforeEach(() => {
        document.body.innerHTML = page({ count: 12, cap: 2 });
    });

    it('disables the unticked boxes at the cap, points them at the hint, and re-enables them below it', () => {
        tick('49');
        expect(capped()).toEqual([]);
        expect(hint().hidden).toBe(true);
        tick('52');
        expect(capped()).toEqual(['7']);
        const seven = document.getElementById('color-7')!;
        expect(seven.getAttribute('aria-describedby')).toBe('nft-filter-cap-color');
        expect(hint().hidden).toBe(false);
        tick('52', false);
        expect(capped()).toEqual([]);
        expect(seven.hasAttribute('aria-describedby')).toBe(false);
        expect(hint().hidden).toBe(true);
    });

    it('keeps the cap after a preview redraws the options', async () => {
        vi.useFakeTimers();
        respond(page({ count: 4, checked: ['49', '52'], cap: 2 }));
        tick('49');
        tick('52');
        await vi.advanceTimersByTimeAsync(300);
        expect(capped()).toEqual(['7']);
    });
});
