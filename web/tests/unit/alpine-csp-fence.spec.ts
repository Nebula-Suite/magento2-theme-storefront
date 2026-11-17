import { describe, expect, it } from 'vitest';
// @ts-expect-error plain .mjs build tool, no declarations
import { alpineCspFence, patchAlpineCspParser } from '../../../tools/alpine-csp-fence.mjs';

const parser = 'Object.getOwnPropertyNames(globalThis).forEach((key) => {\n  if (key === "styleMedia" || key === "sharedStorage")\n    return;\n});';

describe('alpine-csp-fence build patch', () => {
    it('adds fence to the globalThis skip list', () => {
        expect(patchAlpineCspParser(parser)).toContain('key === "sharedStorage" || key === "fence")');
    });

    it('fails the build when the pattern is gone (Alpine bump or #4935 shipped)', () => {
        expect(() => patchAlpineCspParser('var x = 1;')).toThrow(/alpine-csp-fence/);
    });

    it('only touches the @alpinejs/csp ESM module', () => {
        const plugin = alpineCspFence();
        expect(plugin.transform('var x = 1;', '/n/node_modules/alpinejs/dist/module.esm.js')).toBeNull();
        expect(plugin.transform(parser, '/n/node_modules/@alpinejs/csp/dist/module.esm.js').code).toContain('"fence"');
    });
});
