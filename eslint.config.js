import js from '@eslint/js';
import { defineConfig } from 'eslint/config';
import globals from 'globals';
import tseslint from 'typescript-eslint';

// Architecture rules (docs: README "Layout"). Later entries override earlier ones for the same files.
const noKernel = { group: ['manifold-3d', 'manifold-3d/*'], message: 'Only packages/geometry may use the WASM kernel.' };
// Value.Check / Errors / Default are interpreted; the compiler uses new Function, which the site's CSP blocks.
const noCompiler = { group: ['typebox/compile'], message: 'Use typebox/value: the schema compiler needs unsafe-eval.' };
const noNode = { group: ['node:*'], message: 'core and kinds run in the browser, Node and workers alike.' };

export default defineConfig(
  {
    ignores: ['**/dist', '**/node_modules', 'docs/prototype', 'out', 'test-results', 'playwright-report', '.wrangler'],
  },
  js.configs.recommended,
  tseslint.configs.recommended,
  {
    languageOptions: { globals: { ...globals.browser } },
  },
  {
    files: ['**/*.config.{js,ts}', 'scripts/**', 'tests/**', 'e2e/**', 'packages/*/test/**'],
    languageOptions: { globals: { ...globals.node } },
  },
  {
    files: ['**/*.ts'],
    rules: { 'no-restricted-imports': ['error', { patterns: [noKernel, noCompiler] }] },
  },
  {
    files: ['packages/geometry/src/**/*.ts'],
    rules: { 'no-restricted-imports': ['error', { patterns: [noCompiler] }] },
  },
  {
    files: ['packages/core/src/**/*.ts', 'packages/kinds/src/**/*.ts'],
    rules: { 'no-restricted-imports': ['error', { patterns: [noKernel, noCompiler, noNode] }] },
  },
  {
    // The geometry worker hands the bundler's URL of the .wasm to loadKernel(); it may import that asset and nothing
    // else from the kernel package.
    files: ['apps/web/src/geometry.worker.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        { patterns: [{ regex: '^manifold-3d(?!/manifold\\.wasm\\?url$)', message: noKernel.message }, noCompiler, noNode] },
      ],
    },
  },
  {
    files: ['apps/web/src/**/*.ts'],
    ignores: ['apps/web/src/geometry.worker.ts'],
    rules: { 'no-restricted-imports': ['error', { patterns: [noKernel, noCompiler, noNode] }] },
  },
);
