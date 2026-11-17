/**
 * Show/hide password toggle: visible and fieldType flip together, so the
 * input switches between password and text with the icon.
 */
import { describe, expect, it } from 'vitest';
import passwordToggle from '../../ts/components/password-toggle';

describe('toggle', () => {
    it('starts hidden', () => {
        const c = passwordToggle();
        expect(c.visible).toBe(false);
        expect(c.fieldType).toBe('password');
    });

    it('reveals and hides the field again', () => {
        const c = passwordToggle();
        c.toggle();
        expect(c.visible).toBe(true);
        expect(c.fieldType).toBe('text');
        c.toggle();
        expect(c.visible).toBe(false);
        expect(c.fieldType).toBe('password');
    });
});
