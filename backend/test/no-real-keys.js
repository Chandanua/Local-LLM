// Before every test file: no test may see a real key of the owner, so none can ever reach a brain on the internet or wait for his yes to one.
// Tests that need a key give a made-up one (omniKey: 'k').
for (const name of ['OMNIROUTE_API_KEY', 'ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN']) delete process.env[name];
