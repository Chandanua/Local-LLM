import { expect, it } from 'vitest';
import { jsonPublic } from '../src/net/public-fetch.js';
it('no internet in tests', async () => { await expect(jsonPublic('https://api.frankfurter.dev/v1/latest')).rejects.toMatchObject({ code: 'NOT_REACHED' }); });
