/**
 * Search inside a long filter (Siteation/nebula-frontend#781): the hidden box is shown, typing
 * narrows the options (folded ones included), and clearing puts the fold back.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import initFilterSearch, { filterOptions, reveal } from '../../ts/components/filter-search';

const page = (open = false): string => `
    <div class="nft-filter-search" data-nft-filter-search hidden>
        <input id="q" type="search">
        <p role="status" data-empty="No options found"></p>
    </div>
    <ul class="nft-filter-options" id="list">
        <li id="a"><a class="nft-filter-option"><span data-nft-label>Rosé</span></a></li>
        <li id="b"><a class="nft-filter-option"><span data-nft-label>Blue</span></a></li>
        <li class="nft-filter-more">
            <details id="fold"${open ? ' open' : ''}>
                <summary>Show 2 more</summary>
                <ul class="nft-filter-options">
                    <li id="c"><a class="nft-filter-option"><span data-nft-label>Green</span></a></li>
                    <li id="d"><a class="nft-filter-option"><span data-nft-label>Dark blue</span></a></li>
                </ul>
            </details>
        </li>
    </ul>`;

const box = (): HTMLElement => document.querySelector<HTMLElement>('[data-nft-filter-search]')!;
const hidden = (): string[] =>
    Array.from(document.querySelectorAll<HTMLElement>('li[id]')).filter((li) => li.hidden).map((li) => li.id);
const type = (value: string): void => {
    const input = document.getElementById('q') as HTMLInputElement;
    input.value = value;
    input.dispatchEvent(new Event('input', { bubbles: true }));
};

beforeEach(() => {
    document.body.innerHTML = page();
});

describe('reveal', () => {
    it('shows the hidden search box', () => {
        expect(box().hidden).toBe(true);
        reveal();
        expect(box().hidden).toBe(false);
    });
});

describe('filterOptions', () => {
    it('keeps matches, ignoring case and accents, and searches the folded options', () => {
        filterOptions(box(), 'BLUE');
        expect(hidden()).toEqual(['a', 'c']);
        filterOptions(box(), 'rose');
        expect(hidden()).toEqual(['b', 'c', 'd']);
        expect((document.getElementById('fold') as HTMLDetailsElement).open).toBe(true);
    });

    it('marks the list as searching so the fold control steps aside', () => {
        filterOptions(box(), 'g');
        expect(document.getElementById('list')!.hasAttribute('data-searching')).toBe(true);
    });

    it('restores every option and the closed fold when the term is cleared', () => {
        filterOptions(box(), 'green');
        filterOptions(box(), '');
        expect(hidden()).toEqual([]);
        expect((document.getElementById('fold') as HTMLDetailsElement).open).toBe(false);
        expect(document.getElementById('list')!.hasAttribute('data-searching')).toBe(false);
    });

    it('leaves a fold the shopper had open, open', () => {
        document.body.innerHTML = page(true);
        filterOptions(box(), 'green');
        filterOptions(box(), '');
        expect((document.getElementById('fold') as HTMLDetailsElement).open).toBe(true);
    });

    it('says so when nothing matches, and clears the message after', () => {
        filterOptions(box(), 'zzz');
        expect(box().querySelector('[role="status"]')!.textContent).toBe('No options found');
        filterOptions(box(), 'ros');
        expect(box().querySelector('[role="status"]')!.textContent).toBe('');
    });
});

describe('initFilterSearch', () => {
    it('reveals the box and narrows the list as the shopper types', () => {
        initFilterSearch();
        expect(box().hidden).toBe(false);
        type('green');
        expect(hidden()).toEqual(['a', 'b', 'd']);
    });

    it('clears the term on Escape before anything else handles it', () => {
        initFilterSearch();
        type('green');
        const input = document.getElementById('q') as HTMLInputElement;
        input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        expect(input.value).toBe('');
        expect(hidden()).toEqual([]);
    });
});
