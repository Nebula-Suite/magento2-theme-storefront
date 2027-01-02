/**
 * Nebula Storefront search autocomplete (S-35), and the Nebula Find popover.
 *
 * Debounced suggestions from the Nebula Storefront suggest controller. The form still submits
 * to /catalogsearch/result on enter; this only adds a suggestion dropdown. The
 * endpoint comes from the #nft-globals island: a literal here breaks
 * subdirectory installs and store-code-in-URL setups.
 *
 * This posted a `products` query to /graphql until 2026-09-18. Shops block that
 * route as containment for CVE-2026-75650, and the dropdown died there with no
 * symptom a merchant would notice. The controller also formats prices and
 * resolves product URLs, which the browser was doing from the wrong locale and
 * by concatenating a suffix rather than following the url rewrite.
 *
 * Two modes, chosen once from the island. Without a `find` key (Nebula Find off
 * or not installed) this is the classic product dropdown, unchanged. With it,
 * the same form becomes an ARIA 1.2 combobox over a sectioned listbox: popular
 * terms on focus, then terms, categories, pages and products from Find's endpoint.
 * Pages answer only when a module registers that source (Pro's CMS pages); the
 * island's section map then carries `pages`, and without it the group stays empty.
 * The theme knows Find only through that key; it ships no module JS.
 */
import { globals, type StorefrontFindConfig } from '../util/globals';

const MIN_CHARS = 3;
const DEBOUNCE_MS = 250;

interface Suggestion {
    name: string;
    url: string;
    image: string;
    price: string;
}

export type FindSection = 'popular' | 'terms' | 'categories' | 'pages' | 'products' | 'fallback' | 'all';

/** One row of the Find listbox, flattened across sections so the arrow keys walk one list. */
export interface FindOption {
    id: string;
    index: number;
    section: FindSection;
    label: string;
    url: string;
    /** Category path, page snippet or formatted product price; empty for terms. */
    meta: string;
    image: string;
    imageWidth?: number;
    imageHeight?: number;
}

interface FindResponse {
    popular?: unknown;
    terms?: unknown;
    categories?: unknown;
    pages?: unknown;
    products?: unknown;
}

/** Section order in the popover, which is also the order the arrow keys walk. */
const SECTIONS: Array<Exclude<FindSection, 'fallback' | 'all'>> = ['popular', 'terms', 'categories', 'pages', 'products'];

/** How a request ended: applied, superseded by a newer one, or failed for real. */
type Outcome = 'ok' | 'stale' | 'failed';

export interface SearchComponent {
    query: string;
    results: Suggestion[];
    open: boolean;
    loading: boolean;
    /** True when the island carries Nebula Find's config; `legacy` is its inverse for x-if. */
    find: boolean;
    legacy: boolean;
    options: FindOption[];
    active: number;
    activeId: string | null;
    /** Text of the polite live region: the suggestion count. */
    announcement: string;
    /** The visible no-match line; the same text the live region announces, empty otherwise. */
    emptyMessage: string;
    /** The search results page for the typed term, behind "Show all results". */
    allUrl: string;
    init(): void;
    onInput(): void;
    onFocus(): void;
    onKeydown(event: KeyboardEvent): void;
    findInput(cfg: StorefrontFindConfig): void;
    showPopular(cfg: StorefrontFindConfig): void;
    setOptions(options: FindOption[], announceEmpty: boolean): void;
    setActive(index: number): void;
    section(key: FindSection): FindOption[];
    hasSection(key: FindSection): boolean;
    isActive(option: FindOption): boolean;
    go(url: string): void;
    resultsUrl(q: string): string;
    close(): void;
    clear(): void;
    closeDisclosure(): void;
}

export default function search(): AlpineComponent<SearchComponent> {
    const findConfig: StorefrontFindConfig | undefined = globals().find;
    let timer: ReturnType<typeof setTimeout> | undefined;
    // Request-ordering guard: abort the in-flight fetch when a newer query
    // fires, and drop any response (or abort rejection) whose generation is no
    // longer current, so a slow `sh` can never overwrite a fast `shirt`.
    let ctrl: AbortController | null = null;
    let gen = 0;
    // One transport failure stands the component down for the rest of the page
    // view. On a shop that blocks the endpoint every keystroke pause would
    // otherwise repeat a request that cannot succeed, and a WAF counts those
    // against the shopper who typed them. Find's endpoint answers 404 while Find
    // is off, so an island cached from before the switch flipped trips this too.
    let available = true;
    // The listbox id, read from the input's aria-controls; option ids hang off it.
    let listId = 'search-results';
    // Popular terms do not change within a page view; focus reuses the first answer.
    let popular: FindOption[] | null = null;
    let input: HTMLInputElement | null = null;
    // The header <details> the form opens from, when it sits behind the search icon.
    let details: HTMLDetailsElement | null = null;

    /** Drop any pending or in-flight request so its answer can never land. */
    function cancel(): void {
        if (timer) {
            clearTimeout(timer);
        }
        gen++;
        ctrl?.abort();
    }

    /** Fetch `endpoint?q=` and hand the parsed body to `apply`, unless a newer request superseded it. */
    async function request(endpoint: string, q: string, apply: (data: unknown) => void): Promise<Outcome> {
        const mine = ++gen;
        ctrl?.abort();
        ctrl = new AbortController();
        const url = new URL(endpoint, window.location.origin);
        url.searchParams.set('q', q);
        try {
            const res = await fetch(url.toString(), {
                headers: { Accept: 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
                credentials: 'same-origin',
                signal: ctrl.signal,
            });
            // fetch() resolves on HTTP errors, and a blocked or missing
            // route answers with an HTML body that would throw in json()
            // one line later. Distinguishing them here is what lets the
            // abort path below stay a non-event.
            if (!res.ok) {
                throw new Error('suggest endpoint returned ' + res.status);
            }
            const data = await res.json();
            if (mine !== gen) {
                return 'stale'; // superseded while awaiting — newer request owns the UI
            }
            apply(data);
            return 'ok';
        } catch (error) {
            if (mine !== gen) {
                return 'stale'; // an aborted/superseded request must not blank the dropdown
            }
            // An abort is ordinary control flow; anything else means the
            // endpoint is unreachable and retrying will not help.
            if (!(error instanceof DOMException && error.name === 'AbortError')) {
                available = false;
            }
            return 'failed';
        }
    }

    /** Flatten Find's sectioned answer into listbox options, honouring the section switches. */
    function toOptions(data: FindResponse, cfg: StorefrontFindConfig): FindOption[] {
        const rows: Array<Omit<FindOption, 'id' | 'index'>> = [];
        for (const key of SECTIONS) {
            const list = data[key];
            if (!cfg.sections[key] || !Array.isArray(list)) {
                continue;
            }
            for (const row of list as Array<Record<string, unknown>>) {
                const isTerm = key === 'popular' || key === 'terms';
                const label = String((isTerm ? row.text : row.name) ?? '');
                const url = String(row.url ?? '');
                if (label === '' || url === '') {
                    continue;
                }
                let meta = '';
                if (key === 'categories') {
                    meta = String(row.path ?? '');
                } else if (key === 'pages') {
                    meta = String(row.meta ?? '');
                } else if (key === 'products') {
                    meta = String(row.price ?? '');
                }
                const product = key === 'products';
                rows.push({
                    section: key,
                    label,
                    url,
                    meta,
                    image: product ? String(row.image ?? '') : '',
                    imageWidth: product ? Number(row.image_width) || undefined : undefined,
                    imageHeight: product ? Number(row.image_height) || undefined : undefined,
                });
            }
        }
        return rows.map((row, index) => ({ ...row, index, id: `${listId}-opt-${index}` }));
    }

    return {
        query: '',
        results: [],
        open: false,
        loading: false,
        find: findConfig !== undefined,
        legacy: findConfig === undefined,
        options: [],
        active: -1,
        activeId: null,
        announcement: '',
        emptyMessage: '',
        allUrl: '',

        init() {
            input = this.$root.querySelector<HTMLInputElement>('input[name="q"]');
            // x-model writes `query` over the server-rendered value, so a results
            // page would open with an empty box unless the component adopts it.
            this.query = input?.value ?? '';
            listId = input?.getAttribute('aria-controls') || listId;
            // The header renders this form inside a <details> disclosure; opening it
            // leaves focus on the <summary>, where typing goes nowhere.
            const disclosure = this.$root.closest('details');
            details = disclosure;
            const onOutsideClick = (event: MouseEvent) => {
                if (disclosure && !disclosure.contains(event.target as Node)) {
                    disclosure.open = false;
                }
            };
            disclosure?.addEventListener('toggle', () => {
                if (!disclosure.open) {
                    document.removeEventListener('click', onOutsideClick);
                    this.close();
                } else if (input) {
                    document.addEventListener('click', onOutsideClick);
                    input.focus();
                    // focus() leaves the caret at 0 on a prefilled value, so typing
                    // would prepend to the old query.
                    input.setSelectionRange(input.value.length, input.value.length);
                }
            });
            if (disclosure?.open) {
                document.addEventListener('click', onOutsideClick);
            }
            if (findConfig) {
                this.$root.style.setProperty('--find-product-columns', String(findConfig.productColumns || 2));
            }
            // A listener rather than @keydown modifiers: Home, End and Enter keep
            // their text-box meaning unless an option is active, which a modifier
            // cannot decide, and the CSP build allows one statement per handler.
            input?.addEventListener('keydown', (event) => this.onKeydown(event));
            // The inline desktop form sits in no disclosure, so the central restore cannot close it.
            window.addEventListener('nft-bfcache-restore', () => {
                cancel();
                this.loading = false;
                this.close();
            });
        },

        onInput() {
            if (findConfig) {
                this.findInput(findConfig);
                return;
            }
            if (timer) {
                clearTimeout(timer);
            }
            const q = this.query.trim();
            if (q.length < MIN_CHARS || !available) {
                gen++; // a late response for an earlier query must not reopen
                ctrl?.abort();
                this.results = [];
                this.open = false;
                this.loading = false;
                return;
            }
            timer = setTimeout(async () => {
                this.loading = true;
                const outcome = await request(globals().suggestUrl, q, (data) => {
                    const items = (data as { items?: unknown } | null)?.items;
                    this.results = Array.isArray(items) ? (items as Suggestion[]) : [];
                    this.allUrl = this.resultsUrl(q);
                    this.open = this.results.length > 0;
                });
                if (outcome === 'stale') {
                    return;
                }
                if (outcome === 'failed') {
                    this.results = [];
                    this.open = false;
                }
                this.loading = false;
            }, DEBOUNCE_MS);
        },

        onFocus() {
            if (!findConfig) {
                this.open = this.results.length > 0;
                return;
            }
            if (this.query.trim() === '') {
                this.showPopular(findConfig);
                return;
            }
            this.open = this.options.length > 0;
        },

        findInput(cfg: StorefrontFindConfig) {
            const q = this.query.trim();
            if (q === '') {
                cancel();
                this.loading = false;
                this.showPopular(cfg);
                return;
            }
            if (q.length < cfg.minChars || !available) {
                cancel();
                this.setOptions([], false);
                this.loading = false;
                return;
            }
            if (timer) {
                clearTimeout(timer);
            }
            timer = setTimeout(async () => {
                this.loading = true;
                const outcome = await request(cfg.url, q, (data) => {
                    this.setOptions(toOptions((data ?? {}) as FindResponse, cfg), true);
                });
                if (outcome === 'stale') {
                    return;
                }
                if (outcome === 'failed') {
                    this.setOptions([], false);
                }
                this.loading = false;
            }, DEBOUNCE_MS);
        },

        /** The focus state on an empty box: popular terms, fetched at most once per page view. */
        showPopular(cfg: StorefrontFindConfig) {
            if (!cfg.sections.popular || !available) {
                this.setOptions([], false);
                return;
            }
            if (popular) {
                this.setOptions(popular, false);
                return;
            }
            this.loading = true;
            void request(cfg.url, '', (data) => {
                popular = toOptions({ popular: (data as FindResponse | null)?.popular }, cfg);
                this.setOptions(popular, false);
            }).then((outcome) => {
                if (outcome === 'stale') {
                    return; // typing started; the newer lookup owns the listbox
                }
                if (outcome === 'failed') {
                    this.setOptions([], false);
                }
                this.loading = false;
            });
        },

        /**
         * Replace the listbox, clear the active option, and update the live region.
         * A completed lookup with no rows (`announceEmpty`) keeps the popover open with a visible
         * "No suggestions." line and one "Search for ..." option, so a sighted shopper gets what the
         * live region announces and can still reach the results page by keyboard.
         */
        setOptions(options: FindOption[], announceEmpty: boolean) {
            // Translated by the template; English only as a missing-attribute fallback.
            const text = this.$root?.dataset ?? {};
            const q = this.query.trim();
            this.emptyMessage = '';
            if (options.length === 0 && announceEmpty && q !== '') {
                this.emptyMessage = text.findEmpty || 'No suggestions.';
                options = [{
                    id: `${listId}-opt-0`,
                    index: 0,
                    section: 'fallback',
                    label: (text.findSearch || 'Search for \u201c%1\u201d').replace('%1', q),
                    url: this.resultsUrl(q),
                    meta: '',
                    image: '',
                }];
                this.announcement = this.emptyMessage;
            } else if (options.length > 0) {
                this.announcement = (text.findCount || '%1 suggestions available.').replace('%1', String(options.length));
                // Typed lookups only: popular terms on an empty box have no results page to show.
                if (announceEmpty && q !== '') {
                    options = [...options, {
                        id: `${listId}-opt-${options.length}`,
                        index: options.length,
                        section: 'all',
                        label: text.findAll || 'Show all results',
                        url: this.resultsUrl(q),
                        meta: '',
                        image: '',
                    }];
                }
            } else {
                this.announcement = announceEmpty ? text.findEmpty || 'No suggestions.' : '';
            }
            this.options = options;
            this.open = options.length > 0;
            this.setActive(-1);
        },

        setActive(index: number) {
            this.active = index;
            const option = this.options[index];
            this.activeId = option ? option.id : null;
            // Keep the active row in view in a scrolled list (jsdom has no scrollIntoView).
            if (option) {
                document.getElementById(option.id)?.scrollIntoView?.({ block: 'nearest' });
            }
        },

        onKeydown(event: KeyboardEvent) {
            const count = this.options.length;
            switch (event.key) {
                case 'ArrowDown':
                case 'ArrowUp': {
                    if (count === 0) {
                        return;
                    }
                    event.preventDefault();
                    const down = event.key === 'ArrowDown';
                    if (!this.open) {
                        this.open = true;
                        this.setActive(down ? 0 : count - 1);
                    } else if (down) {
                        this.setActive(this.active >= count - 1 ? 0 : this.active + 1);
                    } else {
                        this.setActive(this.active <= 0 ? count - 1 : this.active - 1);
                    }
                    return;
                }
                case 'Home':
                case 'End':
                    if (!this.open || this.active < 0) {
                        return; // still caret keys in the text box
                    }
                    event.preventDefault();
                    this.setActive(event.key === 'Home' ? 0 : count - 1);
                    return;
                case 'Enter':
                    if (!this.open || this.active < 0) {
                        return; // the form submits to the results page as before
                    }
                    event.preventDefault();
                    this.go(this.options[this.active].url);
                    return;
                case 'Escape':
                    // Prevented every time: a type="search" box also clears itself
                    // natively on Escape, and each press peels one layer: results,
                    // then the query, then the header disclosure.
                    if (this.open) {
                        event.preventDefault();
                        this.close();
                    } else if (this.query !== '') {
                        event.preventDefault();
                        this.clear();
                    } else if (details?.open) {
                        event.preventDefault();
                        this.closeDisclosure();
                    }
                    return;
                case 'Tab':
                    this.close(); // focus leaves; the popover must not linger behind it
                    return;
            }
        },

        section(key: FindSection) {
            return this.options.filter((option) => option.section === key);
        },

        hasSection(key: FindSection) {
            return this.options.some((option) => option.section === key);
        },

        isActive(option: FindOption) {
            return option.index === this.active;
        },

        go(url: string) {
            window.location.assign(url);
        },

        /**
         * The search results page for a term: the form's own action, so a store code or custom
         * route in the URL carries over.
         *
         * @param {string} q The typed term.
         * @returns {string} Absolute results URL with `q` set.
         */
        resultsUrl(q: string) {
            const action = (this.$root as HTMLFormElement | undefined)?.action || window.location.href;
            const url = new URL(action, window.location.origin);
            url.searchParams.set('q', q);
            return url.toString();
        },

        close() {
            this.open = false;
            this.setActive(-1);
        },

        clear() {
            cancel();
            this.query = '';
            this.results = [];
            this.setOptions([], false);
            this.open = false;
            this.loading = false;
            if (input) {
                input.value = '';
                input.focus();
            }
        },

        closeDisclosure() {
            this.close();
            if (details) {
                details.open = false;
                details.querySelector('summary')?.focus();
            }
        },
    };
}
