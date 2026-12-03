import { defineConfig } from 'vitest/config';
import { alias, plugins } from './vitest.shared';

/** Unit test + golden test: không cần DB. */
export default defineConfig({
  plugins,
  resolve: { alias },
  test: {
    include: ['packages/*/test/**/*.test.ts', 'apps/*/test/**/*.test.ts', 'tests/golden/**/*.test.ts'],
    exclude: ['**/*.int.test.ts', '**/node_modules/**', '**/dist/**'],
    environment: 'node',
  },
});
