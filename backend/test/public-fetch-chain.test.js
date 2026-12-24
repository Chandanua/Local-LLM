// A server that leaves the middle certificate of its chain out (India's tax office does): it is fetched like a browser does, and only the right one counts.
import { Readable } from 'node:stream';
import { describe, expect, it, vi } from 'vitest';
import { middleOf } from '../src/net/public-fetch.js';

// made-up certificates, public halves only
const MIDDLE = 'MIIBhzCCAS2gAwIBAgIUBVvow95uMH5XGS9ZmwCS7COyEWMwCgYIKoZIzj0EAwIwFzEVMBMGA1UEAwwMTWFkZS11cCByb290MCAXDTI2MTIyNDIyMDkzMloYDzIxMjYxMTMwMjIwOTMyWjAZMRcwFQYDVQQDDA5NYWRlLXVwIG1pZGRsZTBZMBMGByqGSM49AgEGCCqGSM49AwEHA0IABKvELSrLKp30Abv8SqVnI1ExBSP02bsYqgnLC7/i7C+Hdv14J7RSaNPVvj4qziHg+KIlafPWHRwCSgNIv7CkJn+jUzBRMA8GA1UdEwEB/wQFMAMBAf8wHQYDVR0OBBYEFBmm3rbOGNmq2PJSHiwBzrZCZfQCMB8GA1UdIwQYMBaAFL7T9/WoLntLscnJnscAOC/mC0cTMAoGCCqGSM49BAMCA0gAMEUCIDEsAdSepvjdHfpzyD9YNGgsb6t8rFuyABIfT5TfY/W9AiEAu7qEncjobBjcGjiw56EpEtWa0LC8SXlLMTxy2RDwgu0=';
const SAME_NAME = 'MIIBhzCCAS2gAwIBAgIUBVvow95uMH5XGS9ZmwCS7COyEWQwCgYIKoZIzj0EAwIwFzEVMBMGA1UEAwwMTWFkZS11cCByb290MCAXDTI2MTIyNDIyMDkzMloYDzIxMjYxMTMwMjIwOTMyWjAZMRcwFQYDVQQDDA5NYWRlLXVwIG1pZGRsZTBZMBMGByqGSM49AgEGCCqGSM49AwEHA0IABPoaBRxxiAUBHzNfzonD41NfJLh8DejubsK34woyhnYIIENpKCsSvjJQJiENwoSByOjMZl3WFwoGncNTYiPPZBGjUzBRMA8GA1UdEwEB/wQFMAMBAf8wHQYDVR0OBBYEFFId/9Aj8AazYLpzFsa2g+5QrVo+MB8GA1UdIwQYMBaAFL7T9/WoLntLscnJnscAOC/mC0cTMAoGCCqGSM49BAMCA0gAMEUCIQDTmg3eCavb7BAfIIJgpyzqrZOpqBBtfoJdWXN30/oIWgIgFuD9GkPPoGb9dxVlteDTasQu54cg2qTvzdlFKIcwm28='; // the same name, another key
const LEAF = 'MIIB3DCCAYGgAwIBAgIUfL8UdWNVL5w9qiJNPGQYUoN07MkwCgYIKoZIzj0EAwIwGTEXMBUGA1UEAwwOTWFkZS11cCBtaWRkbGUwIBcNMjYxMjI0MjIwOTMyWhgPMjEyNjExMzAyMjA5MzJaMBoxGDAWBgNVBAMMD3d3dy5leGFtcGxlLmNvbTBZMBMGByqGSM49AgEGCCqGSM49AwEHA0IABHMIRiuBwMwtG714AZ7CPDhLx3XKAeBQYjPFfurVGGJrNejrTxtW9pAiRe2ELyPO6YtDpOX5RcBcRacKDcvOy3GjgaMwgaAwCQYDVR0TBAIwADA3BggrBgEFBQcBAQQrMCkwJwYIKwYBBQUHMAKGG2h0dHA6Ly9jYS5leGFtcGxlLmNvbS9tLmNydDAaBgNVHREEEzARgg93d3cuZXhhbXBsZS5jb20wHQYDVR0OBBYEFLgaYnjPyTKQd968zN6ZjBnaAzwaMB8GA1UdIwQYMBaAFBmm3rbOGNmq2PJSHiwBzrZCZfQCMAoGCCqGSM49BAMCA0kAMEYCIQDzXSsQtQspnVIran+oCoYzalcEV8hysq06vli31MuYgQIhAIQjnsl5XAfXymq11gSpa1vtAShVozk4GLUUOmHjGHU0';
const NO_ADDRESS = 'MIIBhDCCASqgAwIBAgIUfL8UdWNVL5w9qiJNPGQYUoN07MowCgYIKoZIzj0EAwIwGTEXMBUGA1UEAwwOTWFkZS11cCBtaWRkbGUwIBcNMjYxMjI0MjIwOTMyWhgPMjEyNjExMzAyMjA5MzJaMBoxGDAWBgNVBAMMD3d3dy5leGFtcGxlLmNvbTBZMBMGByqGSM49AgEGCCqGSM49AwEHA0IABA8Ie3I4OfE7QajZ307CCTKb8KPJmES/KS2zF8HZNxMdZbTY99oCpF7UEGitu+DlYIEyHvQVsVtqGKrcBnvSNN+jTTBLMAkGA1UdEwQCMAAwHQYDVR0OBBYEFLmWK7l86I999/fcXB1qGcouIcyYMB8GA1UdIwQYMBaAFBmm3rbOGNmq2PJSHiwBzrZCZfQCMAoGCCqGSM49BAMCA0gAMEUCIAtaYBpkrKfmGZpc+aGaJ/P+WaHLs0v3WogEABfu3K2HAiEAn38lAv+JPHdf0sYQe1AoIqLGI4g+b9quZvf+drkACXQ=';
const der = (s) => Buffer.from(s, 'base64'); let n = 0;
async function run(leaf, answer) {
  n += 1; const asked = []; const sent = [];
  const connect = (opts, then) => { const s = { getPeerCertificate: () => ({ raw: der(leaf) }), destroy: vi.fn(), on: () => s, write: (x) => sent.push(x) }; setTimeout(then, 0); return s; };
  const open = async (url) => { asked.push(url); if (!answer) throw new Error('not there'); return { status: 200, body: Readable.from([answer]) }; };
  return { pem: await middleOf(`www${n}.example.com`, [{ address: '192.0.2.1', family: 4 }], 443, { connect, open }), asked, sent };
}
describe('the middle certificate', () => {
  it('is fetched from the address in the server\'s own certificate; nothing is sent to the server', async () => { const r = await run(LEAF, der(MIDDLE)); expect(r.pem).toContain('BEGIN CERTIFICATE'); expect(r.asked).toEqual(['http://ca.example.com/m.crt']); expect(r.sent).toEqual([]); });
  it('one that did not sign it does not count, also with the same name', async () => expect((await run(LEAF, der(SAME_NAME))).pem).toBe(null));
  it('one that may sign nothing does not count', async () => expect((await run(LEAF, der(LEAF))).pem).toBe(null));
  it('rubbish, a far too long answer and no answer do not count', async () => { for (const a of [Buffer.from('hello'), Buffer.alloc(30_000, 1), null]) expect((await run(LEAF, a)).pem).toBe(null); });
  it('no address, no request', async () => { const r = await run(NO_ADDRESS, der(MIDDLE)); expect(r.pem).toBe(null); expect(r.asked).toEqual([]); });
});
