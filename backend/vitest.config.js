import { defineConfig } from 'vitest/config';

// 20 s: the limit only catches a test that hangs. With 5 s (the default) one or two slow starters failed on Windows in every whole run, from load alone: one of them needs 3.6 s by itself.
export default defineConfig({ test: { setupFiles: ['./test/no-real-keys.js'], testTimeout: 20000, hookTimeout: 30000 } });
