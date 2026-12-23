import { vi } from 'vitest';

// Before every test file: no test may see a real key of the owner, so none can ever reach a brain on the internet or wait for his yes to one.
// Tests that need a key give a made-up one (omniKey: 'k').
for (const name of ['OMNIROUTE_API_KEY', 'ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN']) delete process.env[name];

// And no test reaches the internet through our own helpers: they look every host up here first (net/public-fetch.js, browser/proxy.js).
vi.mock('node:dns/promises', () => { const lookup = async (host) => { throw Object.assign(new Error(`no real look-ups in tests: ${host}`), { code: 'ENOTFOUND' }); }; return { lookup, default: { lookup } }; });
