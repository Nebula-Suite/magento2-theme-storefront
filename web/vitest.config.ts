import { defineConfig } from 'vitest/config';

/**
 * Unit-test config (Vitest + jsdom), separate from the Playwright configs on
 * purpose: `tests/unit/` runs against jsdom with no store, no browser and no
 * build, so it stays fast enough to gate every push. Playwright keeps
 * `tests/e2e/` and `tests/cross-skin/`; Vitest must never pick those up.
 */
export default defineConfig({
    test: {
        environment: 'jsdom',
        include: ['tests/unit/**/*.spec.ts'],
        pool: 'threads',
        // Reporting only (test:unit:coverage) — no thresholds, so coverage can
        // inform without failing a build. Gating is the integrator's call.
        coverage: {
            provider: 'v8',
            include: ['ts/**/*.ts'],
            reporter: ['text', 'html'],
        },
    },
});
