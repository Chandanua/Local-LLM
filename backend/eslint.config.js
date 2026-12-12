// Errors only matter here (real mistakes); formatting is Prettier's job.
import js from '@eslint/js';

const nodeGlobals = Object.fromEntries(
  ['process', 'console', 'Buffer', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'setImmediate', 'fetch', 'Response',
    'AbortController', 'AbortSignal', 'FormData', 'Blob', 'URL', 'URLSearchParams', 'TextDecoder', 'TextEncoder', 'structuredClone',
    'performance', 'queueMicrotask'].map((name) => [name, 'readonly']),
);

export default [
  { ignores: ['node_modules/**', 'eval/results/**'] },
  js.configs.recommended,
  {
    languageOptions: { ecmaVersion: 'latest', sourceType: 'module', globals: nodeGlobals },
    rules: { 'no-unused-vars': 'warn' },
  },
];
