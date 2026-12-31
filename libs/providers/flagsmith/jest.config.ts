/* eslint-disable */
module.exports = {
  displayName: 'providers-flagsmith',
  preset: '../../../jest.preset.js',
  transform: {
    '^.+\\.[tj]s$': ['ts-jest', { tsconfig: '<rootDir>/tsconfig.spec.json' }],
  },
  moduleFileExtensions: ['ts', 'js', 'html'],
  // The Docker-gated conformance suite has a target of its own. `/src/tck/` is anchored so it cannot
  // match a `tck` directory under `lib/`.
  testPathIgnorePatterns: ['/src/tck/'],
  coverageDirectory: '../../../coverage/libs/providers/flagsmith',
};
