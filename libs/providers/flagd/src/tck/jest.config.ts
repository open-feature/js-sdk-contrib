import type { Config } from 'jest';

/**
 * A Jest project of its own over `src/tck/`, so `npx nx tck providers-flagd` is the only thing that
 * runs the conformance suites. Why they are excluded from the default build is in the README.
 */
const config: Config = {
  displayName: 'providers-flagd-tck',
  clearMocks: true,
  // `cborg` (via flagd-core) ships only ESM, so it is compiled to CommonJS along with the suite. Jest's ESM mode, which
  // the e2e suite uses instead, is not open here: the suite and the TCK both rely on `__dirname`. So run this without
  // `--experimental-vm-modules` in NODE_OPTIONS, under which Jest loads `cborg` as ESM whatever is configured here.
  transform: {
    '^.+\\.[tj]s$': ['ts-jest', { tsconfig: { allowJs: true } }],
  },
  transformIgnorePatterns: ['/node_modules/(?!cborg/)'],
  moduleNameMapper: {
    // its `exports` map has no `require` condition
    '^cborg$': '<rootDir>/../../../../../node_modules/cborg/cborg.js',
    // Workspace libraries resolved through tsconfig paths, which ts-jest does not read.
    '@openfeature/flagd-core': ['<rootDir>/../../../../shared/flagd-core/src'],
    '@openfeature/tck': ['<rootDir>/../../../../shared/tck/src'],
    '(.+)\\.js$': '$1',
  },
  verbose: true,
};

module.exports = config;
