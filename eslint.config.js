import js from '@eslint/js';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    ignores: [
      'dist',
      'dist-backend',
      'node_modules',
      'reference',
      'agentos',
      'playwright-report',
      '.agents',
      '.claude',
      '.tenuvah',
      'design',
      'tools',
      // Dev runs' data folder (store, WebView2 profile): see .gitignore.
      'data',
      // dist/data, kept here while npm run app rebuilds dist (scripts/tinyjs.js).
      '.prysmix-data-keep',
      '.build',
      // tinyjs v0.83.1's docs and source, copied for reference only (docs/tinyjs/SOURCE.md).
      'docs/tinyjs',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.strictTypeChecked,
  {
    languageOptions: {
      parserOptions: {
        project: ['./tsconfig.json', './tsconfig.node.json'],
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      '@typescript-eslint/restrict-template-expressions': ['error', { allowNumber: true }],
    },
  },
  {
    files: ['**/*.js'],
    extends: [tseslint.configs.disableTypeChecked],
    languageOptions: { globals: globals.node },
  },
  {
    // Media fixtures such as sample.ts (MPEG-TS) and sample.mts (AVCHD) share TypeScript's extensions.
    ignores: ['tests/fixtures/'],
  }
);
