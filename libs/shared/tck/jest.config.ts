/* eslint-disable */
module.exports = {
  displayName: 'tck',
  preset: '../../../jest.preset.js',
  testEnvironment: 'node',
  transform: {
    '^.+\.[tj]s$': ['ts-jest', { tsconfig: '<rootDir>/tsconfig.spec.json' }],
  },
  moduleFileExtensions: ['ts', 'js', 'html'],

  // multiProvider.spec.ts does not run yet: the SDK's MultiProvider fails 18 of the 50 scenarios it
  // runs, all from one root cause -- it replaces every child error code with GENERAL, tracked in
  // https://github.com/open-feature/js-sdk/issues/1452 and pinned by multiProviderDefect.spec.ts.
  // Re-enabling is deleting this line.
  testPathIgnorePatterns: ['<rootDir>/src/lib/multiProvider.spec.ts'],
  coverageDirectory: '../../../coverage/libs/shared/tck',
};
