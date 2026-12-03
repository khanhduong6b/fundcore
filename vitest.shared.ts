import { resolve } from 'node:path';
import swc from 'unplugin-swc';

/** Alias workspace package -> source để test không cần build trước. */
export const alias = {
  '@fundcore/kernel': resolve(__dirname, 'packages/kernel/src/index.ts'),
  '@fundcore/contracts': resolve(__dirname, 'packages/contracts/src/index.ts'),
  '@fundcore/core': resolve(__dirname, 'packages/core/src/index.ts'),
};

/** SWC để giữ decorator metadata của NestJS trong test. */
export const plugins = [
  swc.vite({
    jsc: {
      parser: { syntax: 'typescript', decorators: true },
      transform: { legacyDecorator: true, decoratorMetadata: true },
      target: 'es2022',
    },
  }),
];
