/**
 * Order tracking dialog: the link click opens the dialog and fetches the popup URL into the
 * body ref, a failed fetch leaves a status note, and anything but the link is ignored.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { tracking, type TrackingComponent } from '../../ts/orders';

let body: HTMLElement;
let link: HTMLAnchorElement;
let component: TrackingComponent;

const settle = () => new Promise((r) => setTimeout(r, 0));
const clickOn = (el: Element) => ({ currentTarget: el, preventDefault: vi.fn() }) as unknown as MouseEvent;

beforeEach(() => {
    document.body.innerHTML = '<a href="/shipping/tracking/popup/hash/abc">Track</a><div></div>';
    link = document.querySelector('a') as HTMLAnchorElement;
    body = document.querySelector('div') as HTMLElement;
    component = Object.assign(tracking(), { $refs: { body } });
});

afterEach(() => {
    vi.unstubAllGlobals();
});

describe('tracking dialog', () => {
    it('opens and fills the body from the link href', async () => {
        const fetchMock = vi.fn(() => Promise.resolve({ text: () => Promise.resolve('<p>tracking</p>') } as Response));
        vi.stubGlobal('fetch', fetchMock);
        const event = clickOn(link);
        void component.load(event);
        expect(event.preventDefault).toHaveBeenCalledOnce();
        expect(component.open).toBe(true);
        await settle();
        expect(fetchMock).toHaveBeenCalledWith(link.href, expect.objectContaining({ credentials: 'same-origin' }));
        expect(body.innerHTML).toBe('<p>tracking</p>');
    });

    it('leaves a status note when the fetch fails', async () => {
        vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new TypeError('network down'))));
        void component.load(clickOn(link));
        await settle();
        expect(body.querySelector('p')?.textContent).toBeTruthy();
        expect(component.open).toBe(true);
    });

    it('ignores a click that is not on a link', () => {
        void component.load(clickOn(body));
        expect(component.open).toBe(false);
    });
});
