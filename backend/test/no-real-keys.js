import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, vi } from 'vitest';

// Before every test file: no test may see a real key of the owner, so none can ever reach a brain on the internet or wait for his yes to one.
// Tests that need a key give a made-up one (omniKey: 'k').
for (const name of ['OMNIROUTE_API_KEY', 'ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN']) delete process.env[name];

// And no test reaches the internet through our own helpers: they look every host up here first (net/public-fetch.js, browser/proxy.js).
vi.mock('node:dns/promises', () => { const lookup = async (host) => { throw Object.assign(new Error(`no real look-ups in tests: ${host}`), { code: 'ENOTFOUND' }); }; return { lookup, default: { lookup } }; });

// And no test writes to his real Desktop, Documents or Downloads: every test file gets practice folders of its own, thrown away afterwards.
// (A test that gives its own folders to createKnownFolders still does.) Until 2 January 2027 a test that named none saved ten files a run on his Desktop.
const practice = fs.mkdtempSync(path.join(os.tmpdir(), 'llm-practice-'));
for (const [name, folder] of [['DESKTOP_DIR', 'Desktop'], ['DOCUMENTS_DIR', 'Documents'], ['DOWNLOADS_DIR', 'Downloads']]) { process.env[name] = path.join(practice, folder); fs.mkdirSync(process.env[name]); }
afterAll(() => { fs.rmSync(practice, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); });
