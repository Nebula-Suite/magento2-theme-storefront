/**
 * MSRP "Click for price" popup: trigger -> dialog state, the add-to-cart
 * POST contract (product id + form_key + AJAX header), and the T-10 regression
 * where an HTTP error response must surface an error instead of a success
 * toast and a cart refresh.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import msrpPopup, { type MsrpPopupComponent } from '../../ts/components/msrp-popup';

// The memoised globals() fallback, asserted verbatim on the error path.
const ADD_FAILED = 'Could not add the product. Please try again.';

interface FetchCall {
    url: string;
    init: RequestInit;
    resolve(body: unknown, ok?: boolean, status?: number): void;
    resolveBadJson(): void;
    reject(err: unknown): void;
}

let calls: FetchCall[];
let popup: MsrpPopupComponent;
let trigger: HTMLElement;
let messages: CustomEvent[];
let cartUpdates: number;

const settle = () => new Promise((r) => setTimeout(r, 0));

function setup() {
    document.body.innerHTML = `
        <button data-nft-msrp-open
            data-name="Widget"
            data-price="&lt;span&gt;$5.00&lt;/span&gt;"
            data-product-id="7"
            data-add-url="/checkout/cart/add"><span>Click for price</span></button>
        <button id="other">Other</button>`;
    document.cookie = 'form_key=fk123';
    trigger = document.querySelector('[data-nft-msrp-open]') as HTMLElement;

    calls = [];
    vi.stubGlobal('fetch', vi.fn((url: string, init: RequestInit) => {
        return new Promise((resolve, reject) => {
            calls.push({
                url,
                init,
                resolve: (body, ok = true, status = 200) => resolve({
                    ok,
                    status,
                    json: () => Promise.resolve(body),
                } as Response),
                resolveBadJson: () => resolve({
                    ok: true,
                    status: 200,
                    json: () => Promise.reject(new SyntaxError('bad json')),
                } as unknown as Response),
                reject,
            });
        });
    }));

    messages = [];
    cartUpdates = 0;
    window.addEventListener('nft-message', onMessage);
    window.addEventListener('nft-cart-updated', onCartUpdated);

    popup = msrpPopup();
}

const onMessage = (e: Event) => messages.push(e as CustomEvent);
const onCartUpdated = () => cartUpdates++;

const clickOn = (el: Element) => ({ target: el }) as unknown as MouseEvent;
const openFromTrigger = () => popup.openFrom(clickOn(trigger.firstElementChild as Element));

beforeEach(setup);

afterEach(() => {
    window.removeEventListener('nft-message', onMessage);
    window.removeEventListener('nft-cart-updated', onCartUpdated);
    vi.unstubAllGlobals();
});

describe('dialog state', () => {
    it('ignores clicks outside a trigger', () => {
        popup.openFrom(clickOn(document.getElementById('other') as Element));
        expect(popup.open).toBe(false);
    });

    it('fills and opens from the trigger data attributes', () => {
        openFromTrigger();
        expect(popup.name).toBe('Widget');
        expect(popup.price).toBe('<span>$5.00</span>');
        expect(popup.addUrl).toBe('/checkout/cart/add');
        expect(popup.productId).toBe('7');
        expect(popup.open).toBe(true);
    });

    it('closes', () => {
        openFromTrigger();
        popup.close();
        expect(popup.open).toBe(false);
    });
});

describe('add to cart', () => {
    it('does not fetch before a trigger set the add URL', () => {
        void popup.add();
        expect(calls).toHaveLength(0);
    });

    it('posts the product id and form key as an AJAX request', async () => {
        openFromTrigger();
        void popup.add();
        expect(calls).toHaveLength(1);
        expect(calls[0].url).toBe('/checkout/cart/add');
        expect(calls[0].init.method).toBe('POST');
        expect(calls[0].init.credentials).toBe('same-origin');
        expect((calls[0].init.headers as Record<string, string>)['X-Requested-With'])
            .toBe('XMLHttpRequest');
        const body = calls[0].init.body as FormData;
        expect(body.get('product')).toBe('7');
        expect(body.get('form_key')).toBe('fk123');
        calls[0].resolve({});
        await settle();
    });

    it('ignores clicks while a request is in flight', async () => {
        openFromTrigger();
        void popup.add();
        void popup.add();
        expect(calls).toHaveLength(1);
        calls[0].resolve({});
        await settle();
    });

    it('closes and announces the cart update on success', async () => {
        openFromTrigger();
        void popup.add();
        calls[0].resolve({});
        await settle();
        expect(popup.open).toBe(false);
        expect(cartUpdates).toBe(1);
        expect(messages).toHaveLength(0);
        expect(popup.adding).toBe(false);
    });

    it('treats an unparseable response body as a stay-on-page success', async () => {
        openFromTrigger();
        void popup.add();
        calls[0].resolveBadJson();
        await settle();
        expect(popup.open).toBe(false);
        expect(cartUpdates).toBe(1);
    });

    it('follows a backUrl instead of staying on the page', async () => {
        const assign = vi.fn();
        vi.stubGlobal('location', { assign });
        openFromTrigger();
        void popup.add();
        calls[0].resolve({ backUrl: '/customer/account/login' });
        await settle();
        expect(assign).toHaveBeenCalledWith('/customer/account/login');
        expect(popup.open).toBe(true);
        expect(cartUpdates).toBe(0);
        expect(popup.adding).toBe(false);
    });

    it('surfaces an error, not a cart update, on an HTTP error (T-10)', async () => {
        openFromTrigger();
        void popup.add();
        calls[0].resolve({}, false, 400);
        await settle();
        expect(cartUpdates).toBe(0);
        expect(popup.open).toBe(true);
        expect(messages).toHaveLength(1);
        expect(messages[0].detail).toEqual({ type: 'error', text: ADD_FAILED });
        expect(popup.adding).toBe(false);
    });

    it('surfaces an error when the network request rejects', async () => {
        openFromTrigger();
        void popup.add();
        calls[0].reject(new TypeError('network down'));
        await settle();
        expect(cartUpdates).toBe(0);
        expect(messages).toHaveLength(1);
        expect(messages[0].detail).toEqual({ type: 'error', text: ADD_FAILED });
        expect(popup.adding).toBe(false);
    });
});
