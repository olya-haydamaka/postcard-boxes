import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['packages/*/test/**/*.test.ts', 'tests/**/*.test.ts'],
    environment: 'node',
    // Parity tests build boxes with the manifold kernel and read the reference STLs.
    testTimeout: 120_000,
  },
});
