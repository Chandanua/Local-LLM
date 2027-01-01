// Errors only matter here (real mistakes); formatting is Prettier's job.
import js from '@eslint/js';
import react from 'eslint-plugin-react';
import reactHooks from 'eslint-plugin-react-hooks';

const readonly = (names) => Object.fromEntries(names.map((name) => [name, 'readonly']));

const browser = readonly([
  'window', 'document', 'navigator', 'console', 'fetch', 'crypto', 'localStorage', 'setTimeout', 'clearTimeout', 'setInterval',
  'clearInterval', 'requestAnimationFrame', 'cancelAnimationFrame', 'AbortController', 'AbortSignal', 'FormData', 'Blob', 'File',
  'FileReader', 'Image', 'URL', 'TextDecoder', 'TextEncoder', 'ResizeObserver', 'performance', 'Event', 'CustomEvent', 'Notification',
]);
const node = readonly(['process', 'module', 'require', '__dirname', 'console']);

export default [
  { ignores: ['dist/**', 'node_modules/**', 'public/vad/**'] },
  js.configs.recommended,
  react.configs.flat.recommended,
  react.configs.flat['jsx-runtime'],
  { settings: { react: { version: 'detect' } } },
  {
    files: ['**/*.{js,jsx,mjs}'],
    plugins: { 'react-hooks': reactHooks },
    languageOptions: { ecmaVersion: 'latest', sourceType: 'module', globals: browser, parserOptions: { ecmaFeatures: { jsx: true } } },
    rules: {
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'warn',
      'react/prop-types': 'off',
      'no-unused-vars': ['warn', { caughtErrors: 'none', varsIgnorePattern: '^React$', argsIgnorePattern: '^_' }],
      // every colour lives in src/look/tokens.css; the page only names them
      'no-restricted-syntax': ['error', ...['Literal[value=', 'TemplateElement[value.raw='].map((s) => ({ selector: `${s}/#[0-9a-fA-F]{3,8}\\b|rgba?\\(|hsla?\\(|\\b(bg|text|border|ring|from|via|to|fill|stroke|divide|accent|placeholder)-(white|black|gray|slate|zinc|red|green|blue|cyan|sky|teal|amber|yellow|orange|purple|violet|pink)\\b/]`, message: 'A colour belongs in src/look/tokens.css.' }))],
    },
  },
  { files: ['*.config.{js,mjs,cjs}'], languageOptions: { globals: node } },
  { files: ['**/*.cjs'], languageOptions: { sourceType: 'commonjs' } },
];
