import tseslint from 'typescript-eslint';

/**
 * ESLint over the theme's TypeScript (issue #65 / T-26). Flat config,
 * typescript-eslint recommended. Scope is the authored sources and the unit
 * specs; dist and the Playwright artefacts are generated or vendored.
 */
export default tseslint.config(
    { ignores: ['dist/**', 'node_modules/**', 'playwright-report/**', 'test-results/**', 'coverage/**'] },
    ...tseslint.configs.recommended,
    {
        files: ['ts/**/*.ts', 'tests/**/*.ts', '*.ts', '*.js'],
        rules: {
            // The components read loosely-typed JSON islands and Magento JSON
            // endpoints; explicit `any` at those seams is deliberate.
            '@typescript-eslint/no-explicit-any': 'off',
        },
    },
);
