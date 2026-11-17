/**
 * Reduced motion skips Alpine x-transition on x-show toggles (#1106).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import initReducedMotion from '../../ts/reduced-motion';

type Transitioned = HTMLElement & { _x_transition?: unknown };
type Proto = { _x_toggleAndCascadeWithTransitions?: (el: Transitioned, value: boolean, show: () => void, hide: () => void) => void };

const proto = window.Element.prototype as unknown as Proto;
let matches: boolean;
let seen: unknown[];

beforeEach(() => {
    matches = false;
    seen = [];
    proto._x_toggleAndCascadeWithTransitions = (el) => {
        seen.push(el._x_transition);
    };
    vi.stubGlobal('matchMedia', () => ({ get matches() { return matches; } }));
    initReducedMotion();
});

afterEach(() => {
    delete proto._x_toggleAndCascadeWithTransitions;
    vi.unstubAllGlobals();
});

function toggle(el: Transitioned): void {
    proto._x_toggleAndCascadeWithTransitions?.call(el, el, true, () => {}, () => {});
}

describe('initReducedMotion', () => {
    it('keeps the transition when motion is allowed', () => {
        const el: Transitioned = document.createElement('div');
        el._x_transition = { enter: {} };
        toggle(el);
        expect(seen).toEqual([el._x_transition]);
    });

    it('hides the transition from the toggle and restores it when motion is reduced', () => {
        const el: Transitioned = document.createElement('div');
        const transition = { enter: {} };
        el._x_transition = transition;
        matches = true;
        toggle(el);
        expect(seen).toEqual([undefined]);
        expect(el._x_transition).toBe(transition);
    });

    it('follows a change of the setting without re-initialising', () => {
        const el: Transitioned = document.createElement('div');
        el._x_transition = { enter: {} };
        matches = true;
        toggle(el);
        matches = false;
        toggle(el);
        expect(seen).toEqual([undefined, el._x_transition]);
    });
});
