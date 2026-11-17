/**
 * nftScope: seeds reactive state from the direct-child JSON island, replacing
 * the inline x-data object literals the CSP build forbids.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import scope from '../../ts/components/scope';

function make(islandJson: string | null) {
    const el = document.createElement('div');
    if (islandJson !== null) {
        el.innerHTML = `<script type="application/json">${islandJson}</script>`;
    }
    document.body.append(el);
    const component = scope() as any;
    component.$el = el;
    component.init();
    return component;
}

beforeEach(() => {
    document.body.innerHTML = '';
});

describe('init', () => {
    it('copies the island keys onto the component as state', () => {
        const c = make('{"open":false,"tab":"details"}');
        expect(c.open).toBe(false);
        expect(c.tab).toBe('details');
    });

    it('seeds nothing without an island', () => {
        const c = make(null);
        expect(Object.keys(c)).toEqual(['init', '$el']);
    });

    it('seeds nothing from a malformed island', () => {
        const c = make('{not json');
        expect(Object.keys(c)).toEqual(['init', '$el']);
    });
});
