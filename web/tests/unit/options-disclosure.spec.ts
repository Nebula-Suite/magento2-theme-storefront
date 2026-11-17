/**
 * PDP custom options disclosure: a failing required control inside a closed
 * <details> reopens it, so native validation can focus the field.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import initOptionsDisclosure from '../../ts/components/options-disclosure';

const details = (): HTMLDetailsElement => document.querySelector('details') as HTMLDetailsElement;

describe('options disclosure', () => {
    beforeEach(() => {
        document.body.innerHTML = `
            <details data-nft-options-disclosure>
                <summary>Options</summary>
                <input id="opt" name="options[1]" required>
            </details>
            <details><summary>Other</summary><input id="other" required></details>`;
        initOptionsDisclosure();
    });

    it('opens when a required control inside fires invalid', () => {
        document.getElementById('opt')?.dispatchEvent(new Event('invalid'));
        expect(details().open).toBe(true);
    });

    it('leaves an unmarked details alone', () => {
        document.getElementById('other')?.dispatchEvent(new Event('invalid'));
        expect(document.querySelectorAll('details')[1].open).toBe(false);
    });
});
