/**
 * Filter partial reload (Siteation/nebula-frontend#779): filter and list links reload the
 * filters and the product list in place from the same URL, and anything unexpected falls back
 * to a full navigation.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import initFilters, { applyMode, load, reload } from '../../ts/components/filters';

const page = (count: number, partial = true): string => `
    <div class="nft-filters-bar" data-nft-filters-bar><button>Filter (${count})</button></div>
    <nav id="nft-filters" data-nft-filters${partial ? ' data-nft-partial' : ''}>
        <h2 tabindex="-1">Filter</h2>
        <details><summary>Colour</summary><a id="red" href="/shop.html?color=red">Red</a></details>
        <details><summary>Size</summary><a href="/shop.html?size=m">M</a></details>
        <button data-nft-filters-apply>Show ${count} products</button>
    </nav>
    <div data-nft-products>
        <h2 class="sr-only" data-nft-list-heading>Products</h2>
        <div data-nft-reload><a id="dir" href="/shop.html?product_list_dir=desc">Desc</a></div>
        <ol><li><a id="card" href="/red-shirt.html">Red shirt</a></li><li>count ${count}</li></ol>
        <nav class="nft-pager"><a id="next" href="/shop.html?p=2">Next</a></nav>
    </div>`;

const respond = (body: string, ok = true, url = ''): void => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok, status: ok ? 200 : 500, url, text: () => Promise.resolve(body) }));
};

const click = (id: string): MouseEvent => {
    const event = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 });
    document.getElementById(id)!.dispatchEvent(event);
    return event;
};

const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

beforeEach(() => {
    document.body.innerHTML = page(12);
    history.replaceState(null, '', '/shop.html');
});

afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
});

describe('reload', () => {
    it('declines when Find has not marked the drawer, so the caller navigates', () => {
        document.body.innerHTML = page(12, false);
        respond(page(3));
        expect(reload('/shop.html?color=red')).toBe(false);
        expect(fetch).not.toHaveBeenCalled();
    });

    it('declines another origin', () => {
        respond(page(3));
        expect(reload('https://elsewhere.example/shop.html')).toBe(false);
    });

    it('fetches the same URL with no extra header, so the page cache keys it by URL', async () => {
        respond(page(3));
        expect(reload('/shop.html?color=red')).toBe(true);
        await settle();
        const [url, init] = vi.mocked(fetch).mock.calls[0];
        expect(url).toBe(`${location.origin}/shop.html?color=red`);
        expect((init as RequestInit).headers).toBeUndefined();
    });
});

describe('clicks', () => {
    beforeEach(() => {
        initFilters();
    });

    it('swaps the bar, the drawer children and the list, and pushes the URL', async () => {
        const drawer = document.getElementById('nft-filters');
        respond(page(3), true, `${location.origin}/shop.html?color=red`);
        expect(click('red').defaultPrevented).toBe(true);
        await settle();
        expect(document.getElementById('nft-filters')).toBe(drawer);
        expect(document.querySelector('[data-nft-filters-bar]')!.textContent).toContain('Filter (3)');
        expect(document.querySelector('[data-nft-filters-apply]')!.textContent).toBe('Show 3 products');
        expect(document.querySelector('[data-nft-products]')!.textContent).toContain('count 3');
        expect(document.querySelector('[data-nft-products]')!.hasAttribute('aria-busy')).toBe(false);
        expect(location.search).toBe('?color=red');
        expect(document.querySelector('[role="status"]')!.textContent).toBe('Show 3 products');
    });

    it('keeps groups the shopper opened open', async () => {
        document.querySelectorAll('details')[1].open = true;
        respond(page(3));
        click('red');
        await settle();
        expect(document.querySelectorAll('details')[1].open).toBe(true);
        expect(document.querySelectorAll('details')[0].open).toBe(false);
    });

    it('reloads from toolbar and pager links but leaves product links alone', async () => {
        respond(page(3));
        expect(click('dir').defaultPrevented).toBe(true);
        await settle();
        expect(click('next').defaultPrevented).toBe(true);
        await settle();
        const card = click('card');
        expect(card.defaultPrevented).toBe(false);
        card.preventDefault();
    });

    it('navigates in full when the response is an error page', async () => {
        const assign = vi.fn();
        vi.stubGlobal('location', { ...location, assign, href: location.href, origin: location.origin });
        respond('<p>error</p>', false);
        await load('/shop.html?color=red');
        expect(assign).toHaveBeenCalledWith('/shop.html?color=red');
    });

    it('navigates in full when the response has no product list', async () => {
        const assign = vi.fn();
        vi.stubGlobal('location', { ...location, assign, href: location.href, origin: location.origin });
        respond('<main>redirected to a product</main>', true, '/red-shirt.html');
        await load('/shop.html?q=red+shirt');
        expect(assign).toHaveBeenCalledWith('/red-shirt.html');
    });

    it('reloads without pushing on Back', async () => {
        const push = vi.spyOn(history, 'pushState');
        respond(page(7));
        window.dispatchEvent(new PopStateEvent('popstate', { state: { nftFilters: true } }));
        await settle();
        expect(document.querySelector('[data-nft-products]')!.textContent).toContain('count 7');
        expect(push).not.toHaveBeenCalled();
    });
});

describe('landing on the list (Siteation/nebula-frontend#895)', () => {
    const rect = (top: number): void => {
        vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(() => ({ top }) as DOMRect);
    };

    beforeEach(() => {
        Element.prototype.scrollIntoView = vi.fn();
        initFilters();
    });

    it('focuses the list heading and scrolls when a pager link is used and the top is above the view', async () => {
        rect(-300);
        respond(page(5));
        click('next');
        await settle();
        expect(document.activeElement?.matches('[data-nft-list-heading]')).toBe(true);
        expect(Element.prototype.scrollIntoView).toHaveBeenCalledWith({ block: 'start', behavior: 'smooth' });
    });

    it('does not scroll when the list top is already in view', async () => {
        rect(80);
        respond(page(5));
        click('dir');
        await settle();
        expect(Element.prototype.scrollIntoView).not.toHaveBeenCalled();
    });

    it('scrolls without animation under prefers-reduced-motion', async () => {
        rect(-300);
        vi.stubGlobal('matchMedia', (query: string) => ({
            matches: query.includes('reduced-motion'), addEventListener: vi.fn(),
        }));
        respond(page(5));
        click('next');
        await settle();
        expect(Element.prototype.scrollIntoView).toHaveBeenCalledWith({ block: 'start', behavior: 'auto' });
    });
});

describe('focus in the open phone drawer (Siteation/nebula-frontend#892)', () => {
    const tab = (shiftKey = false): KeyboardEvent => {
        const event = new KeyboardEvent('keydown', { key: 'Tab', shiftKey, bubbles: true, cancelable: true });
        document.activeElement!.dispatchEvent(event);
        return event;
    };

    beforeEach(() => {
        const nav = document.querySelector<HTMLElement>('[data-nft-filters]')!;
        const matches = nav.matches.bind(nav);
        vi.spyOn(nav, 'matches').mockImplementation((selector: string) => selector === ':popover-open' || matches(selector));
        vi.spyOn(HTMLElement.prototype, 'getClientRects').mockReturnValue([{}] as unknown as DOMRectList);
        initFilters();
    });

    it('wraps Tab from the last control to the first', () => {
        document.querySelector<HTMLElement>('[data-nft-filters-apply]')!.focus();
        expect(tab().defaultPrevented).toBe(true);
        expect(document.activeElement?.tagName).toBe('SUMMARY');
    });

    it('wraps Shift+Tab from the first control to the last', () => {
        document.querySelector<HTMLElement>('summary')!.focus();
        expect(tab(true).defaultPrevented).toBe(true);
        expect(document.activeElement?.matches('[data-nft-filters-apply]')).toBe(true);
    });

    it('leaves Tab alone between the ends', () => {
        document.getElementById('red')!.focus();
        expect(tab().defaultPrevented).toBe(false);
    });
});

describe('apply mode per presentation (Siteation/nebula-frontend#943)', () => {
    const drawer = (mode: string, wide: boolean): void => {
        document.body.innerHTML = `<nav data-nft-filters data-nft-filters-mode="${mode}"
            data-apply-desktop="instant" data-apply-mobile="button"></nav>`;
        vi.stubGlobal('matchMedia', (query: string) => ({ matches: wide && query.includes('1024px') }));
    };

    it('uses the desktop setting for the lg sidebar column', () => {
        drawer('sidebar', true);
        expect(applyMode()).toBe('instant');
    });

    it('uses the phone setting for the sidebar drawer below lg', () => {
        drawer('sidebar', false);
        expect(applyMode()).toBe('button');
    });

    it('uses the phone setting for the off-canvas panel at desktop width', () => {
        drawer('offcanvas', true);
        expect(applyMode()).toBe('button');
    });
});
