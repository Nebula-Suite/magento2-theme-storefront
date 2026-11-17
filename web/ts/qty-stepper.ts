/**
 * NFT qty-stepper enhancement (WS4d Phase 4 Session C).
 *
 * Progressive enhancement for the `.qty-stepper` component (PDP add-to-cart qty +
 * cart line-item qty). The native <input type="number"> is fully usable on its own
 * (typeable, native validation); this vanilla module wires the −/+ buttons to step
 * the field, clamping to the input's own min/max/step and firing `input`/`change`
 * so anything listening (Alpine bindings, native validation) reacts as if the user
 * typed. No Alpine scope needed, so one delegated listener covers every stepper on
 * the page (PDP and cart), and it CSP-safe (bundle JS, no inline handlers).
 *
 * Native-HTML-first ladder: native input → CSS chrome → THIS vanilla JS. If the
 * script never runs, the field still works; the buttons are inert but the input is
 * typeable, so quantity can still be set.
 */

function fieldOf(stepper: Element): HTMLInputElement | null {
    return stepper.querySelector<HTMLInputElement>(':scope > input');
}

function clamp(value: number, min: number, max: number): number {
    if (Number.isFinite(min)) value = Math.max(min, value);
    if (Number.isFinite(max)) value = Math.min(max, value);
    return value;
}

function step(field: HTMLInputElement, direction: number): void {
    const stepAttr = parseFloat(field.step);
    const stepSize = Number.isFinite(stepAttr) && stepAttr > 0 ? stepAttr : 1;
    const min = field.min === '' ? Number.NaN : parseFloat(field.min);
    const max = field.max === '' ? Number.NaN : parseFloat(field.max);
    const current = parseFloat(field.value);
    const base = Number.isFinite(current) ? current : Number.isFinite(min) ? min : 0;

    const next = clamp(base + direction * stepSize, min, max);
    // Normalise trailing float noise (0.1 steps) without forcing integers.
    const rounded = Math.round(next * 1e6) / 1e6;
    if (rounded === current) return;

    field.value = String(rounded);
    field.dispatchEvent(new Event('input', { bubbles: true }));
    field.dispatchEvent(new Event('change', { bubbles: true }));
    syncDisabled(field);
}

/** Reflect min/max bounds on the −/+ buttons of a stepper. */
function syncDisabled(field: HTMLInputElement): void {
    const stepper = field.closest('.qty-stepper');
    if (!stepper) return;
    const value = parseFloat(field.value);
    const min = field.min === '' ? Number.NaN : parseFloat(field.min);
    const max = field.max === '' ? Number.NaN : parseFloat(field.max);
    stepper.querySelectorAll<HTMLButtonElement>(':scope > button').forEach((btn) => {
        const dir = Number(btn.dataset.qtyStep);
        if (!Number.isFinite(value)) {
            btn.disabled = false;
            return;
        }
        btn.disabled =
            (dir < 0 && Number.isFinite(min) && value <= min) ||
            (dir > 0 && Number.isFinite(max) && value >= max);
    });
}

export default function initQtyStepper(): void {
    // One delegated click handler for every stepper on the page.
    document.addEventListener('click', (event) => {
        const target = event.target as Element | null;
        const btn = target?.closest<HTMLButtonElement>('.qty-stepper > button');
        if (!btn) return;
        const stepper = btn.closest('.qty-stepper');
        const field = stepper ? fieldOf(stepper) : null;
        if (!field) return;
        step(field, Number(btn.dataset.qtyStep) < 0 ? -1 : 1);
    });

    // Keep the buttons' bound state in sync when the field is typed in directly.
    document.addEventListener('input', (event) => {
        const target = event.target as Element | null;
        if (target?.matches('.qty-stepper > input')) {
            syncDisabled(target as HTMLInputElement);
        }
    });

    // Initial bound state for any steppers present at load.
    document.querySelectorAll<HTMLInputElement>('.qty-stepper > input').forEach(syncDisabled);
}
