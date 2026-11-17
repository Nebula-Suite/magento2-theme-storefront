/**
 * readConfig reads a component's seed JSON from the direct-child island
 * (CSP migration, P2) and falls back on every malformed shape, because a
 * broken island must degrade to defaults, never throw during Alpine init.
 */
import { describe, expect, it } from 'vitest';
import { readConfig } from '../../ts/util/config';

function host(innerHtml: string): HTMLElement {
    const el = document.createElement('div');
    el.innerHTML = innerHtml;
    return el;
}

describe('readConfig', () => {
    it('parses the direct-child JSON island', () => {
        const el = host('<script type="application/json">{"open":true}</script>');
        expect(readConfig(el, {})).toEqual({ open: true });
    });

    it('returns the fallback when there is no island', () => {
        expect(readConfig(host('<p>content</p>'), { a: 1 })).toEqual({ a: 1 });
    });

    it('ignores an island that is not a direct child', () => {
        const el = host('<div><script type="application/json">{"open":true}</script></div>');
        expect(readConfig(el, 'fallback')).toBe('fallback');
    });

    it('ignores a script without the JSON type', () => {
        const el = host('<script>{"open":true}</script>');
        expect(readConfig(el, 'fallback')).toBe('fallback');
    });

    it('returns the fallback on malformed JSON', () => {
        const el = host('<script type="application/json">{not json</script>');
        expect(readConfig(el, [])).toEqual([]);
    });

    it('returns the fallback on JSON null', () => {
        const el = host('<script type="application/json">null</script>');
        expect(readConfig(el, { a: 1 })).toEqual({ a: 1 });
    });

    it('returns the fallback on an empty island', () => {
        const el = host('<script type="application/json"></script>');
        expect(readConfig(el, { a: 1 })).toEqual({ a: 1 });
    });
});
