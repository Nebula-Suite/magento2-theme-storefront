/**
 * Reduced motion for Alpine's x-transition. Alpine writes transition durations as inline styles
 * while it transitions, and an inline style beats every author rule, so CSS alone cannot honour
 * the preference there. Instead, while `prefers-reduced-motion: reduce` matches, every x-show
 * toggle runs as if its element had no transition: Alpine's own instant show/hide path, with its
 * bookkeeping untouched. The query is read per toggle, so a change to the setting applies at once.
 */

const REDUCE = '(prefers-reduced-motion: reduce)';

type Toggle = (this: Element, el: Element & { _x_transition?: unknown }, value: boolean, show: () => void, hide: () => void) => void;

/**
 * Wrap Alpine's x-show toggle so it skips the element's transition while reduced motion is on.
 * Must run after Alpine is imported (which defines the toggle) and before Alpine.start().
 *
 * @returns {void}
 */
export default function initReducedMotion(): void {
    const proto = window.Element.prototype as Element & { _x_toggleAndCascadeWithTransitions?: Toggle };
    const toggle = proto._x_toggleAndCascadeWithTransitions;
    const query = window.matchMedia?.(REDUCE);
    if (!toggle || !query) {
        return;
    }
    proto._x_toggleAndCascadeWithTransitions = function (el, value, show, hide) {
        if (!query.matches || !el._x_transition) {
            toggle.call(this, el, value, show, hide);
            return;
        }
        const transition = el._x_transition;
        delete el._x_transition;
        try {
            toggle.call(this, el, value, show, hide);
        } finally {
            el._x_transition = transition;
        }
    };
}
