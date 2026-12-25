import js from '@eslint/js';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    ignores: [
      'dist',
      'dist-backend',
      'dist-frontend',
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
      // tinyjs v0.83.3's docs and source, copied for reference only (docs/tinyjs/SOURCE.md).
      'docs/tinyjs',
      // Other projects' code, copied in unchanged (its licences: release/THIRD_PARTY_LICENSES.txt).
      'src/frontend/books/vendor/*.js',
      // Written by Emscripten (scripts/ffmpeg/build.sh).
      'src/frontend/media/ffmpeg/*.js',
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
