import { defineConfig } from 'vitest/config';
import { alias, plugins } from './vitest.shared';

/** Integration test: mongodb-memory-server (replica set 1 node). Lần đầu sẽ tải binary mongod. */
export default defineConfig({
  plugins,
  resolve: { alias },
  test: {
    include: ['packages/*/test/**/*.int.test.ts', 'apps/*/test/**/*.int.test.ts'],
    environment: 'node',
    testTimeout: 60_000,
    hookTimeout: 300_000,
    fileParallelism: false,
  },
});
