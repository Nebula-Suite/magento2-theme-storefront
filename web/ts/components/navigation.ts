/**
 * NFT top navigation component.
 *
 * First NFT Alpine component. Pattern: components are plain factory functions
 * registered with Alpine.data(name, factory) in core.ts, so all logic lives in
 * TypeScript and the phtml only references the registered name plus simple
 * directives. Markup is server rendered from the Navigation view model.
 *
 * Dropdowns (`[data-nav-panel]`) and the mobile panel (`[data-nav-mobile]`) are auto popovers:
 * the browser keeps one open at a time, light dismisses them and closes them on Escape. Full
 * width panels (mega, cards, the megamenu and shop panels) stay in the page under the header,
 * shown by `openId`, because a top layer panel would cover the header it hangs from.
 *
 * Desktop: hover or focus opens a bar panel, a click opens a directory panel; Escape, focus
 * leaving or opening another menu closes it. Mobile: the toggle opens the panel, and parents
 * expand as an accordion.
 */
export interface NavigationComponent {
    openId: number | string | null;
    mobileOpen: boolean;
    expandedId: number | null;
    closeTimer: ReturnType<typeof setTimeout> | undefined;
    init(): void;
    open(id: number | string): void;
    close(): void;
    dismiss(): void;
    toggle(id: number | string): void;
    focusOut(): void;
    escapeClose(): void;
    isOpen(id: number | string): boolean;
    panelToggled(event: ToggleEvent): void;
    mobileToggled(event: ToggleEvent): void;
    toggleExpand(id: number): void;
    isExpanded(id: number): boolean;
    slotsVisible(): boolean;
}

/** A popover with the `source` option of showPopover(), which lib.dom does not type yet. */
interface SourcedPopover extends HTMLElement {
    showPopover(options?: { source?: HTMLElement }): void;
}

const PANEL = '[data-nav-panel]';
const MOBILE = '[data-nav-mobile]';

/** Hover intent: how long the pointer may be off a menu before it closes. */
export const CLOSE_DELAY = 150;

/**
 * The panel a top-level item opens.
 *
 * @param id the item id, or 'more'
 * @returns the panel element, or null when the item has none
 */
function panelOf(id: number | string): HTMLElement | null {
    return document.getElementById(`nft-nav-panel-${id}`);
}

/**
 * The control that opens a panel: the one naming it in aria-controls, else the element just
 * before it (a bar item's link).
 *
 * @param panel a menu panel
 * @returns the trigger, or null
 */
function triggerOf(panel: HTMLElement): HTMLElement | null {
    const named = panel.id ? document.querySelector<HTMLElement>(`[aria-controls="${panel.id}"]`) : null;
    return named ?? (panel.previousElementSibling as HTMLElement | null);
}

/**
 * The visible control that opens the mobile panel (the header toggle or the departments row).
 *
 * @param panel the mobile panel
 * @returns the toggle, or null
 */
function toggleOf(panel: HTMLElement): HTMLElement | null {
    const toggles = document.querySelectorAll<HTMLElement>(`[popovertarget="${panel.id}"]`);
    return [...toggles].find((toggle) => toggle.getClientRects().length > 0) ?? null;
}

/**
 * Every popover on the page that is showing.
 *
 * @returns the open popovers, in document order
 */
function openPopovers(): HTMLElement[] {
    return [...document.querySelectorAll<HTMLElement>('[popover]')].filter((el) => el.matches(':popover-open'));
}

/**
 * Hides every open dropdown panel.
 *
 * @returns {void}
 */
function hidePanels(): void {
    for (const panel of openPopovers()) {
        if (panel.matches(PANEL)) {
            panel.hidePopover();
        }
    }
}

export default function navigation(): AlpineComponent<NavigationComponent> {
    return {
        openId: null,
        mobileOpen: false,
        expandedId: null,
        closeTimer: undefined,

        init() {
            window.addEventListener('nft-bfcache-restore', () => {
                this.dismiss();
                for (const panel of openPopovers()) {
                    if (panel.matches(MOBILE)) {
                        panel.hidePopover();
                    }
                }
            });
        },

        /**
         * Opens an item's panel: its popover, or the full width panel through openId.
         *
         * @param id the item id, or 'more'
         * @returns {void}
         */
        open(id) {
            clearTimeout(this.closeTimer);
            const panel = panelOf(id);
            if (!panel?.hasAttribute('popover')) {
                if (this.openId !== id) {
                    hidePanels();
                }
                this.openId = id;
                return;
            }
            if (!panel.matches(':popover-open')) {
                // The source anchors the panel; popovertarget on the trigger keeps its clicks from light dismiss.
                (panel as SourcedPopover).showPopover({ source: triggerOf(panel) ?? undefined });
            }
        },

        /**
         * Closes the open panel once the pointer has stayed off it for CLOSE_DELAY, so crossing
         * the gap between a trigger and its panel does not close and reopen it.
         *
         * @returns {void}
         */
        close() {
            clearTimeout(this.closeTimer);
            this.closeTimer = setTimeout(() => this.dismiss(), CLOSE_DELAY);
        },

        /**
         * Closes every desktop panel now.
         *
         * @returns {void}
         */
        dismiss() {
            clearTimeout(this.closeTimer);
            this.openId = null;
            hidePanels();
        },

        /**
         * Click trigger of a full width panel.
         *
         * @param id the item id
         * @returns {void}
         */
        toggle(id) {
            if (this.openId === id) {
                this.openId = null;
                return;
            }
            hidePanels();
            this.openId = id;
        },

        /**
         * Closes the open panel once focus leaves the element this is bound on (an item, or the
         * whole bar), so tabbing past the last link dismisses it. A null relatedTarget is a
         * click on nothing focusable, which light dismiss or click.outside already handles.
         *
         * @returns {void}
         */
        focusOut() {
            const event = this.$event as FocusEvent;
            const scope = event.currentTarget as HTMLElement | null;
            const next = event.relatedTarget as Node | null;
            if (scope && next && !scope.contains(next)) {
                this.dismiss();
            }
        },

        /**
         * Single Escape handler for the header, referenced as one statement from the templates
         * (the @alpinejs/csp build cannot parse `close(); closeMobile()`).
         *
         * Focus inside a closing menu goes back to its trigger. A popover opened by hover or by
         * showPopover() has no invoker to return it to, so this does it for every menu.
         *
         * @returns {void}
         */
        escapeClose() {
            const open = openPopovers();
            // Another popover (a switcher, the account menu) takes this Escape; the browser closes it.
            if (open.some((el) => !el.matches(`${PANEL}, ${MOBILE}`))) {
                return;
            }
            const focused = document.activeElement;
            for (const panel of open) {
                if (panel.contains(focused)) {
                    (panel.matches(MOBILE) ? toggleOf(panel) : triggerOf(panel))?.focus();
                }
                panel.hidePopover();
            }
            if (this.openId !== null) {
                const panel = panelOf(this.openId);
                if (panel?.contains(focused)) {
                    triggerOf(panel)?.focus();
                }
            }
            this.dismiss();
        },

        /**
         * Whether a full width panel is open.
         *
         * @param id the item id
         * @returns {boolean}
         */
        isOpen(id) {
            return this.openId === id;
        },

        /**
         * A dropdown opened or closed: mirrors it on its trigger's aria-expanded and closes a
         * full width panel, so two menus are never open together.
         *
         * @param event the popover's toggle event
         * @returns {void}
         */
        panelToggled(event) {
            const panel = event.target as HTMLElement;
            const trigger = triggerOf(panel);
            const opened = event.newState === 'open';
            if (trigger?.hasAttribute('aria-expanded')) {
                trigger.setAttribute('aria-expanded', opened ? 'true' : 'false');
            }
            if (opened) {
                this.openId = null;
            }
        },

        /**
         * The mobile panel opened or closed: mirrors it for the toggle's state and icon, and
         * collapses the accordion on close.
         *
         * @param event the popover's toggle event
         * @returns {void}
         */
        mobileToggled(event) {
            this.mobileOpen = event.newState === 'open';
            if (!this.mobileOpen) {
                this.expandedId = null;
            }
        },

        /**
         * Expands one mobile parent, or collapses it when it is the open one.
         *
         * @param id the item id
         * @returns {void}
         */
        toggleExpand(id) {
            this.expandedId = this.expandedId === id ? null : id;
        },

        /**
         * Whether a mobile parent is expanded.
         *
         * @param id the item id
         * @returns {boolean}
         */
        isExpanded(id) {
            return this.expandedId === id;
        },

        /**
         * The heading and bottom slots sit around the category list, so they step aside while
         * a submenu is open rather than float above it.
         *
         * @returns {boolean}
         */
        slotsVisible() {
            return this.expandedId === null;
        },
    };
}
