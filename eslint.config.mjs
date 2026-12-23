import nextVitals from 'eslint-config-next/core-web-vitals';
import nextTypescript from 'eslint-config-next/typescript';

const config = [
  { ignores: ['node_modules/**', '.next*/**', 'out/**', 'build/**', 'next-env.d.ts', 'playwright-report/**', 'test-results/**'] },
  ...nextVitals,
  ...nextTypescript,
  {
    // React Compiler rules that arrived with eslint-config-next 16. Existing code predates them, so they only warn for now
    files: ['**/*.{js,jsx,mjs,ts,tsx}'],
    rules: {
      'react-hooks/purity': 'warn',
      'react-hooks/refs': 'warn',
      'react-hooks/set-state-in-effect': 'warn',
      'react-hooks/static-components': 'warn',
    },
  },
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
