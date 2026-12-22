import { FlatCompat } from '@eslint/eslintrc';

const compat = new FlatCompat({ baseDirectory: import.meta.dirname });

const config = [
  { ignores: ['node_modules/**', '.next*/**', 'out/**', 'build/**', 'next-env.d.ts', 'playwright-report/**', 'test-results/**'] },
  ...compat.extends('next/core-web-vitals', 'next/typescript'),
  {
    // Playwright fixtures receive a callback named `use`, which the rule mistakes for React's `use` hook
    files: ['e2e/**'],
    rules: { 'react-hooks/rules-of-hooks': 'off' },
  },
  {
    // CommonJS config files load plugins with require()
    files: ['*.js'],
    rules: { '@typescript-eslint/no-require-imports': 'off' },
  },
];

export default config;
