/**
 * Ranh giới module (modular monolith):
 *  1. Module trong packages/core/src/<module> chỉ được import module khác qua public facade <module>/index.ts
 *  2. Tầng domain thuần: không import NestJS, mongoose, infra, application
 *  3. kernel không phụ thuộc gì trong repo (và chỉ decimal.js bên ngoài)
 *  4. apps chỉ dùng @fundcore/core qua entry public (không deep import vào src/dist)
 *  5. Không vòng lặp phụ thuộc
 */
/** @type {import('dependency-cruiser').IConfiguration} */
module.exports = {
  forbidden: [
    {
      name: 'module-via-facade-only',
      severity: 'error',
      comment: 'Gọi module khác qua index.ts (facade), không import ruột của nó',
      from: { path: '^packages/core/src/([^/]+)/' },
      to: {
        path: '^packages/core/src/[^/]+/.+',
        pathNot: ['^packages/core/src/$1/', '^packages/core/src/[^/]+/index\\.ts$'],
      },
    },
    {
      name: 'domain-is-pure',
      severity: 'error',
      comment: 'domain không phụ thuộc framework/hạ tầng',
      from: { path: '/domain/' },
      to: { path: ['/infra/', '/application/', 'node_modules/(@nestjs|mongoose|mongodb|agenda)/'] },
    },
    {
      name: 'kernel-is-leaf',
      severity: 'error',
      from: { path: '^packages/kernel/' },
      to: { path: ['^packages/(core|contracts)/', '^apps/', 'node_modules/'], pathNot: ['/decimal\\.js/'] },
    },
    {
      name: 'contracts-is-leaf',
      severity: 'error',
      from: { path: '^packages/contracts/' },
      to: { path: ['^packages/(core|kernel)/', '^apps/', 'node_modules/'] },
    },
    {
      name: 'no-deep-import-core',
      severity: 'error',
      from: { path: '^apps/' },
      to: { path: '^packages/core/src/(?!index\\.ts$)' },
    },
    { name: 'no-circular', severity: 'error', from: {}, to: { circular: true } },
  ],
  options: {
    doNotFollow: { path: 'node_modules' },
    exclude: { path: ['/dist/', '/test/', '\\.test\\.ts$'] },
    tsPreCompilationDeps: true,
    tsConfig: { fileName: 'tsconfig.json' },
    combinedDependencies: true,
    enhancedResolveOptions: { exportsFields: ['exports'], conditionNames: ['import', 'require', 'node', 'default'] },
  },
};
