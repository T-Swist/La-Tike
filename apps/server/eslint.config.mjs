import base from '@latike/config/eslint/base';

export default [
  ...base,
  {
    // Scripts and the seed run from a terminal, where console output is the point.
    files: ['prisma/**/*.ts', 'src/scripts/**/*.ts'],
    rules: { 'no-console': 'off' },
  },
];
