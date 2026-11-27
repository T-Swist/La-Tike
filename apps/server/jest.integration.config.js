// Real-database integration tests. Needs TEST_DATABASE_URL pointing at a
// database named latike_test (global-setup refuses anything else) and Redis.
// Run with `pnpm test:int`; the unit config never matches *.int-spec.ts.
module.exports = {
  preset: 'ts-jest',
  testEnvironment: 'node',
  rootDir: '.',
  roots: ['<rootDir>/test/integration'],
  testRegex: '.*\\.int-spec\\.ts$',
  globalSetup: '<rootDir>/test/integration/global-setup.ts',
  setupFiles: ['<rootDir>/test/integration/env.ts'],
  testTimeout: 30000,
};
