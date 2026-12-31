import type { Config } from 'jest';

/**
 * A Jest project of its own over `src/tck/`, so `npx nx tck providers-flagsmith` is the only thing
 * that runs the conformance suite.
 */
const config: Config = {
  displayName: 'providers-flagsmith-tck',
  clearMocks: true,
  preset: 'ts-jest',
  transform: {
    '^.+\\.[tj]s$': ['ts-jest', { tsconfig: '<rootDir>/../../tsconfig.spec.json' }],
  },
  // A workspace library resolved through tsconfig paths, which ts-jest does not read.
  moduleNameMapper: {
    '^@openfeature/tck$': '<rootDir>/../../../../shared/tck/src',
  },
  verbose: true,
};

module.exports = config;
