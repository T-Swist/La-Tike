// Unit tests: *.spec.ts beside the file they test. Never touches a database.
module.exports = {
  preset: 'ts-jest',
  testEnvironment: 'node',
  rootDir: 'src',
  testRegex: '.*\\.spec\\.ts$',
  coverageDirectory: '../coverage',
  collectCoverageFrom: ['**/*.ts', '!**/*.module.ts', '!main.ts'],
};
