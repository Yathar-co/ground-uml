// Lint rules: TypeScript-aware recommended checks plus React's rules of hooks
// (a hook after an early return crashes the UI at runtime).
import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import reactHooks from 'eslint-plugin-react-hooks';
import globals from 'globals';

export default tseslint.config(
  { ignores: ['dist', '_site', 'src-tauri/target', 'src-tauri/gen', 'node_modules', 'build'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['src/**/*.{ts,tsx}'],
    languageOptions: { globals: globals.browser },
    plugins: { 'react-hooks': reactHooks },
    rules: {
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'warn',
    },
  },
  {
    files: ['scripts/**/*.{js,mjs,cjs}', '*.config.{js,ts}', 'tests/**/*.ts'],
    languageOptions: { globals: globals.node },
  },
  {
    rules: {
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
      '@typescript-eslint/no-explicit-any': 'error',
    },
  },
  // The end-to-end test passes some callbacks into the page, where browser globals exist.
  { files: ['scripts/e2e*.mjs'], languageOptions: { globals: { ...globals.node, ...globals.browser } } },
  { files: ['site/**/*.js'], languageOptions: { sourceType: 'script', globals: globals.browser } },
);
