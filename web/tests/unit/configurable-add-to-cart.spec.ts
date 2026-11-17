/**
 * T-10 regression: the add-to-cart POST must check res.ok. fetch() resolves on
 * HTTP errors, so a 400/500 fell through to `nft-cart-updated` and the shopper
 * was told the product was added. T-27: the error copy comes from the island.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

interface FetchCall {
    resolve(body: unknown, ok?: boolean, status?: number): void;
    rejectRaw(err: unknown): void;
}

let calls: FetchCall[];
let component: any;
let dispatched: Array<{ event: string; detail?: unknown }>;

async function setup(globalsJson: Record<string, unknown> = {}) {
    document.body.innerHTML = '';
    const island = document.createElement('script');
    island.id = 'nft-globals';
    island.type = 'application/json';
    island.textContent = JSON.stringify(globalsJson);
    document.body.append(island);

    calls = [];
    vi.stubGlobal('fetch', vi.fn(() => new Promise((resolve, reject) => {
        calls.push({
            resolve: (body, ok = true, status = 200) => resolve({
                ok,
                status,
                json: () => (typeof body === 'string'
                    ? Promise.reject(new SyntaxError('not JSON'))
                    : Promise.resolve(body)),
            } as Response),
            rejectRaw: reject,
        });
    })));

    vi.resetModules();
    const configurable = (await import('../../ts/components/configurable')).default;
    component = configurable();
    component.config = {};
    component.selected = {};
    dispatched = [];
    component.$dispatch = (event: string, detail?: unknown) => {
        dispatched.push({ event, detail });
    };
    return component;
}

function submit() {
    const form = document.createElement('form');
    form.action = 'https://example.test/checkout/cart/add/product/1/';
    document.body.append(form);
    const promise = component.addToCart({
        preventDefault() {},
        currentTarget: form,
    } as unknown as Event);
    return promise as Promise<void>;
}

beforeEach(async () => {
    await setup({ i18n: { addToCartFailed: 'Kon het product niet toevoegen.' } });
});

afterEach(() => {
    vi.unstubAllGlobals();
});

describe('addToCart (T-10)', () => {
    it('200 with a backUrl redirects', async () => {
        const assign = vi.fn();
        vi.stubGlobal('location', { assign });
        const p = submit();
        calls[0].resolve({ backUrl: 'https://example.test/checkout/cart/' });
        await p;
        expect(assign).toHaveBeenCalledWith('https://example.test/checkout/cart/');
        expect(dispatched).toEqual([]);
    });

    it('200 with an empty body refreshes the cart', async () => {
        const p = submit();
        calls[0].resolve('');
        await p;
        expect(dispatched.map((d) => d.event)).toEqual(['nft-cart-updated']);
        expect(component.submitting).toBe(false);
    });

    it('400 dispatches an island-translated error and never nft-cart-updated', async () => {
        const p = submit();
        calls[0].resolve('<html>Bad Request</html>', false, 400);
        await p;
        expect(dispatched).toEqual([{
            event: 'nft-message',
            detail: { type: 'error', text: 'Kon het product niet toevoegen.' },
        }]);
        expect(component.submitting).toBe(false);
    });

    it('500 dispatches an error and never nft-cart-updated', async () => {
        const p = submit();
        calls[0].resolve('<html>Internal Server Error</html>', false, 500);
        await p;
        expect(dispatched.map((d) => d.event)).toEqual(['nft-message']);
        expect(dispatched.map((d) => d.event)).not.toContain('nft-cart-updated');
    });

    it('a network failure dispatches an island-translated error', async () => {
        const p = submit();
        calls[0].rejectRaw(new TypeError('network down'));
        await p;
        expect(dispatched).toEqual([{
            event: 'nft-message',
            detail: { type: 'error', text: 'Kon het product niet toevoegen.' },
        }]);
        expect(component.submitting).toBe(false);
    });
});
