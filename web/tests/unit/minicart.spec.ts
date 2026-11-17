/**
 * Mini cart component (S-24): reads the customerData store's cart section
 * reactively and coerces every field defensively, because the section bag is
 * server-shaped and may be cold, partial, or carry strings.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import minicart from '../../ts/components/minicart';

function make(cart: Record<string, unknown>, failed: string[] = []) {
    const component = minicart() as any;
    component.$store = { customerData: { get: () => cart, reload: vi.fn(() => Promise.resolve()), failed } };
    return component;
}

describe('count', () => {
    it('reads the summary count', () => {
        expect(make({ summary_count: 3 }).count).toBe(3);
    });

    it('coerces a string count', () => {
        expect(make({ summary_count: '4' }).count).toBe(4);
    });

    it('is 0 on a cold or garbled section', () => {
        expect(make({}).count).toBe(0);
        expect(make({ summary_count: 'soon' }).count).toBe(0);
    });
});

describe('subtotal', () => {
    it('passes a string subtotal through', () => {
        expect(make({ subtotal: '$12.00' }).subtotal).toBe('$12.00');
    });

    it('is empty when the subtotal is missing or not a string', () => {
        expect(make({}).subtotal).toBe('');
        expect(make({ subtotal: 12 }).subtotal).toBe('');
    });
});

describe('items', () => {
    it('passes an item array through', () => {
        const items = [{ item_id: 1 }];
        expect(make({ items }).items).toBe(items);
    });

    it('is empty when items is missing or not an array', () => {
        expect(make({}).items).toEqual([]);
        expect(make({ items: 'none' }).items).toEqual([]);
    });
});

describe('failed load (#494)', () => {
    it('is failed when the cart has no items and its load failed', () => {
        const c = make({}, ['cart']);
        expect(c.loaded).toBe(false);
        expect(c.failed).toBe(true);
    });

    it('is not failed while the cart is still loading', () => {
        expect(make({}).failed).toBe(false);
    });

    it('is not failed when a cart is held, even if a later load failed', () => {
        expect(make({ items: [] }, ['cart']).failed).toBe(false);
    });

    it('retry refetches the cart section', () => {
        const c = make({}, ['cart']);
        c.retry();
        expect(c.$store.customerData.reload).toHaveBeenCalledWith(['cart']);
    });
});

describe('reveal', () => {
    it('opens a closed dialog modally and leaves an open one alone', () => {
        const c = make({});
        const dialog = document.createElement('dialog');
        dialog.showModal = vi.fn(() => dialog.setAttribute('open', ''));
        c.$refs = { panel: dialog };
        c.reveal();
        c.reveal();
        expect(dialog.showModal).toHaveBeenCalledTimes(1);
    });

    it('shows a closed popover and leaves an open one alone', () => {
        const c = make({});
        const panel = document.createElement('div');
        let open = false;
        panel.matches = vi.fn(() => open);
        panel.showPopover = vi.fn(() => { open = true; });
        c.$refs = { panel };
        c.reveal();
        c.reveal();
        expect(panel.showPopover).toHaveBeenCalledTimes(1);
    });
});

describe('itemLabels', () => {
    it('returns nothing when no module added labels', () => {
        expect(make({}).itemLabels({})).toEqual([]);
        expect(make({}).itemLabels({ labels: 'Sale' })).toEqual([]);
    });

    it('keeps text and image labels with every field as a string', () => {
        const labels = make({}).itemLabels({
            labels: [
                { text: 'Sale', class: 'nebula-label --sale' },
                { text: 'Eco', class: 'nebula-label', image: '/media/eco.png' },
            ],
        });
        expect(labels).toEqual([
            { text: 'Sale', class: 'nebula-label --sale', image: '' },
            { text: 'Eco', class: 'nebula-label', image: '/media/eco.png' },
        ]);
    });

    it('drops entries that are not objects or carry neither text nor image', () => {
        const labels = make({}).itemLabels({ labels: [null, 'New', { class: 'x' }, { text: 'New' }] });
        expect(labels).toEqual([{ text: 'New', class: '', image: '' }]);
    });
});

describe('optionLines', () => {
    // Shapes taken from the cart section Magento sends: plain values, a file option whose value is
    // a link (with a plain print_value beside it), and downloadable links as an array.
    it('lists a configurable line as label and value', () => {
        const lines = make({}).optionLines({
            options: [
                { label: 'Size', value: 'M', option_id: 145, option_value: '168' },
                { label: 'Color', value: 'Purple', option_id: 93, option_value: '57' },
            ],
        });
        expect(lines).toEqual([
            { label: 'Size', value: 'M' },
            { label: 'Color', value: 'Purple' },
        ]);
    });

    it('prefers the plain print_value over a value holding markup', () => {
        const lines = make({}).optionLines({
            options: [{ label: 'Artwork', value: '<a href="/dl">art.png</a> 1 x 1 px.', print_value: 'art.png 1 x 1 px.' }],
        });
        expect(lines).toEqual([{ label: 'Artwork', value: 'art.png 1 x 1 px.' }]);
    });

    it('joins an array of values and strips markup when there is no print_value', () => {
        const lines = make({}).optionLines({
            options: [
                { label: 'Downloads', value: ["Beginner's Yoga", 'Bonus'] },
                { label: 'Note', value: '<b>Gift</b>' },
            ],
        });
        expect(lines).toEqual([
            { label: 'Downloads', value: "Beginner's Yoga, Bonus" },
            { label: 'Note', value: 'Gift' },
        ]);
    });

    // Core sends a typed text option escaped in value and raw in print_value; a select title arrives
    // escaped in both. Each comes back as the literal text, not dropped as a tag, and x-text prints
    // it as text.
    it('keeps a typed value that looks like markup as literal text', () => {
        const lines = make({}).optionLines({
            options: [
                { label: 'Engraving', value: '&lt;img src=x onerror=alert(1)&gt;', print_value: '<img src=x onerror=alert(1)>' },
                { label: 'Size', value: 'S &amp; M', print_value: 'S &amp; M' },
            ],
        });
        expect(lines).toEqual([
            { label: 'Engraving', value: '<img src=x onerror=alert(1)>' },
            { label: 'Size', value: 'S & M' },
        ]);
    });

    it('is empty for an item without options or with a garbled list', () => {
        expect(make({}).optionLines({})).toEqual([]);
        expect(make({}).optionLines({ options: 'x' })).toEqual([]);
    });
});

describe('productName', () => {
    // Core sends product_name already escaped, so a sample-data "&trade;" arrives as an entity and
    // x-text would print it literally. Decoding to text keeps it inert: x-text never parses markup.
    it('decodes entities to their characters', () => {
        expect(make({}).productName({ product_name: 'Harmony Lumaflex&trade; Strength Band Kit' })).toBe(
            'Harmony Lumaflex™ Strength Band Kit',
        );
        expect(make({}).productName({ product_name: 'Tee &amp; Shorts' })).toBe('Tee & Shorts');
    });

    it('keeps an escaped tag as literal text', () => {
        expect(make({}).productName({ product_name: '&lt;img src=x onerror=alert(1)&gt;' })).toBe(
            '<img src=x onerror=alert(1)>',
        );
    });

    it('is empty without a name', () => {
        expect(make({}).productName({})).toBe('');
    });
});

describe('send', () => {
    const UPDATE_FAILED = 'Could not update the cart. Please try again.';
    let toasts: Array<{ type: string; text: string }>;
    const onMessage = (e: Event) => toasts.push((e as CustomEvent).detail);

    function stubFetch(response: Partial<Response> | Error) {
        const fetchMock = vi.fn(() =>
            response instanceof Error ? Promise.reject(response) : Promise.resolve(response as Response));
        vi.stubGlobal('fetch', fetchMock);
        return fetchMock;
    }

    function setUp() {
        toasts = [];
        window.addEventListener('nft-message', onMessage);
        document.cookie = 'form_key=abc123; path=/';
    }

    afterEach(() => {
        window.removeEventListener('nft-message', onMessage);
        vi.unstubAllGlobals();
    });

    it('posts the quantity with the form key, then reloads only the cart section', async () => {
        setUp();
        const fetchMock = stubFetch({ ok: true, json: () => Promise.resolve({ success: true }) });
        const component = make({});
        const form = document.createElement('form');
        form.innerHTML = '<input name="item_id" value="7"><input name="item_qty" value="3">';

        await component.updateQty({ target: form });

        const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
        expect(url).toMatch(/checkout\/sidebar\/updateItemQty$/);
        const body = init.body as FormData;
        expect([body.get('item_id'), body.get('item_qty'), body.get('form_key')]).toEqual(['7', '3', 'abc123']);
        expect(component.$store.customerData.reload).toHaveBeenCalledWith(['cart']);
        expect(toasts).toEqual([]);
        expect(component.busy).toBe(false);
    });

    it('removes the line named by the button', async () => {
        setUp();
        const fetchMock = stubFetch({ ok: true, json: () => Promise.resolve({ success: true }) });
        const component = make({});
        const button = document.createElement('button');
        button.dataset.itemId = '9';

        await component.removeItem({ currentTarget: button });

        const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
        expect(url).toMatch(/checkout\/sidebar\/removeItem$/);
        expect((init.body as FormData).get('item_id')).toBe('9');
    });

    it('toasts the server error and keeps the cart as is', async () => {
        setUp();
        stubFetch({ ok: true, json: () => Promise.resolve({ success: false, error_message: 'Only 2 left' }) });
        const component = make({});

        await component.send('updateItemQty', new FormData());

        expect(toasts).toEqual([{ type: 'error', text: 'Only 2 left' }]);
        expect(component.$store.customerData.reload).not.toHaveBeenCalled();
    });

    it('toasts the generic error on an HTTP or network failure', async () => {
        setUp();
        stubFetch({ ok: false, status: 500 });
        await make({}).send('removeItem', new FormData());
        stubFetch(new Error('offline'));
        await make({}).send('removeItem', new FormData());

        expect(toasts).toEqual([
            { type: 'error', text: UPDATE_FAILED },
            { type: 'error', text: UPDATE_FAILED },
        ]);
    });

    it('ignores a second action while one is in flight', async () => {
        setUp();
        const fetchMock = stubFetch({ ok: true, json: () => Promise.resolve({ success: true }) });
        const component = make({});
        component.busy = true;

        await component.send('removeItem', new FormData());

        expect(fetchMock).not.toHaveBeenCalled();
    });
});
