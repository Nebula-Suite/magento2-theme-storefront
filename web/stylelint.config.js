/**
 * Stylelint over the theme's layered CSS (issue #65 / T-26).
 *
 * The gate exists to catch what a build cannot: parse-level mistakes, unknown
 * properties/at-rules/selectors, duplicate declarations — the T-04 class of
 * silent damage. It deliberately does NOT enforce notation preferences
 * (alpha percentages, hue units, hex length, empty-line placement): the
 * codebase predates the gate, and reformatting churn hides real findings in
 * review.
 *
 * Ignored files: `generated/` is machine-written.
 */
export default {
    extends: 'stylelint-config-standard',
    ignoreFiles: [
        'css/generated/**',
        'dist/**',
        'node_modules/**',
    ],
    rules: {
        // Tailwind v4 at-rules are part of this build's language.
        'at-rule-no-unknown': [true, {
            ignoreAtRules: ['source', 'theme', 'variant', 'utility', 'apply', 'config', 'plugin', 'reference'],
        }],
        // @apply preludes are Tailwind class lists, not standard CSS preludes,
        // and @import sits mid-file in the Tailwind entry by design.
        'at-rule-prelude-no-invalid': null,
        'at-rule-no-deprecated': [true, { ignoreAtRules: ['apply'] }],
        'no-invalid-position-at-import-rule': null,
        // `clip` is the classic screen-reader-only pattern, mirrored from the
        // Fylgja components; modernising it is a visual change, not lint.
        'property-no-deprecated': [true, { ignoreProperties: ['clip'] }],
        // Notation/formatting preferences, switched off (see header comment).
        'alpha-value-notation': null,
        'hue-degree-notation': null,
        'color-hex-length': null,
        'length-zero-no-unit': null,
        'value-keyword-case': null,
        'comment-empty-line-before': null,
        'rule-empty-line-before': null,
        'declaration-empty-line-before': null,
        'at-rule-empty-line-before': null,
        'custom-property-empty-line-before': null,
        'declaration-block-single-line-max-declarations': null,
        'declaration-block-no-redundant-longhand-properties': null,
        'media-feature-range-notation': null,
        'property-no-vendor-prefix': null,
        'value-no-vendor-prefix': null,
        'import-notation': null,
        'no-descending-specificity': null,
        'no-duplicate-selectors': null,
        'selector-class-pattern': null,
        'custom-property-pattern': null,
        'keyframes-name-pattern': null,
        'number-max-precision': null,
    },
};
