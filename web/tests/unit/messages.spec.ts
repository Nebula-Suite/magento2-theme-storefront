/**
 * Flash messages component (S-13): drains the mage-messages cookie exactly
 * once (delete after read, even when malformed, so nothing repeats or
 * accumulates), tolerates malformed payloads, and auto-dismisses only the
 * transient types.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import messages from '../../ts/components/messages';

const COOKIE = 'mage-messages';

function setCookie(value: string) {
    document.cookie = `${COOKIE}=${encodeURIComponent(value)}`;
}

function make() {
    const component = messages() as any;
    component.init();
    return component;
}

beforeEach(() => {
    vi.useFakeTimers();
    document.cookie = `${COOKIE}=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT`;
});

afterEach(() => {
    vi.useRealTimers();
});

describe('init', () => {
    it('renders the cookie messages and deletes the cookie', () => {
        setCookie('[{"type":"error","text":"Boom"},{"type":"success","text":"Done"}]');
        const c = make();
        expect(c.messages.map((m: { type: string; text: string }) => [m.type, m.text]))
            .toEqual([['error', 'Boom'], ['success', 'Done']]);
        expect(document.cookie).not.toContain(COOKIE + '=');
    });

    it('does nothing without a cookie', () => {
        const c = make();
        expect(c.messages).toEqual([]);
    });

    it('deletes a malformed cookie without rendering', () => {
        setCookie('{not json');
        const c = make();
        expect(c.messages).toEqual([]);
        expect(document.cookie).not.toContain(COOKIE + '=');
    });

    it('ignores a payload that is not an array', () => {
        setCookie('{"type":"error","text":"Boom"}');
        const c = make();
        expect(c.messages).toEqual([]);
    });

    it('skips entries without a text and defaults a missing type to notice', () => {
        setCookie('[{"type":"error"},{"text":"Untyped"},null]');
        const c = make();
        expect(c.messages).toHaveLength(1);
        expect(c.messages[0]).toMatchObject({ type: 'notice', text: 'Untyped' });
    });
});

describe('add / dismiss', () => {
    it('auto-dismisses success and notice messages after the delay', () => {
        const c = make();
        c.add('success', 'Saved');
        c.add('notice', 'Heads up');
        expect(c.messages).toHaveLength(2);
        vi.advanceTimersByTime(6000);
        expect(c.messages).toEqual([]);
    });

    it('keeps error and warning messages until dismissed by hand', () => {
        const c = make();
        c.add('error', 'Boom');
        c.add('warning', 'Careful');
        vi.advanceTimersByTime(60000);
        expect(c.messages).toHaveLength(2);
    });

    it('dismisses by id, leaving the others', () => {
        const c = make();
        c.add('error', 'One');
        c.add('error', 'Two');
        c.dismiss(c.messages[0].id);
        expect(c.messages.map((m: { text: string }) => m.text)).toEqual(['Two']);
    });

    it('accepts a CustomEvent with detail', () => {
        const c = make();
        const ev = new CustomEvent('nft-message', {
            detail: { type: 'success', text: 'Event message' },
        });
        c.add(ev);
        expect(c.messages).toHaveLength(1);
        expect(c.messages[0]).toMatchObject({ type: 'success', text: 'Event message' });
    });

    it('reads detail from this.$event when called without arguments', () => {
        const c = make();
        c.$event = new CustomEvent('nft-message', {
            detail: { type: 'error', text: 'Window message' },
        });
        c.add();
        expect(c.messages).toHaveLength(1);
        expect(c.messages[0]).toMatchObject({ type: 'error', text: 'Window message' });
    });
});

describe('bfcache restore (#1104)', () => {
    it('clears the toasts the restored page still showed', () => {
        setCookie('[{"type":"error","text":"Boom"}]');
        const c = make();
        window.dispatchEvent(new CustomEvent('nft-bfcache-restore'));
        expect(c.messages).toEqual([]);
    });
});
