export default {
  displayName: 'soccer-stats-video-api',
  preset: '../../../jest.preset.js',
  testEnvironment: 'node',
  transform: {
    '/node_modules/(@tus/[^/]+|srvx)/.+\\.m?js$':
      '<rootDir>/tests/support/es-module-transform.js',
    '^.+\\.[tj]s$': ['ts-jest', { tsconfig: '<rootDir>/tsconfig.spec.json' }],
  },
  transformIgnorePatterns: ['/node_modules/(?!(.*/)?(@tus|srvx)/)'],
  moduleFileExtensions: ['ts', 'js', 'html'],
  coverageDirectory: '../../../coverage/apps/soccer-stats/video-api',
};
