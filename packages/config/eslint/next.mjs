// ESLint flat config for the Next.js apps: the shared base plus the React hooks rules.
import reactHooks from 'eslint-plugin-react-hooks';
import base from './base.mjs';

export default [
  ...base,
  {
    files: ['**/*.ts', '**/*.tsx'],
    plugins: { 'react-hooks': reactHooks },
    rules: reactHooks.configs.recommended.rules,
  },
  {
    ignores: ['.next/', 'out/', 'next-env.d.ts'],
  },
];
