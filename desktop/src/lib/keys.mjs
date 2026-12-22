// MASTER I 1B.9: his keys. A key comes from the key window, goes straight into Windows' own encryption for his user (Electron safeStorage) and is kept
// as an encrypted text in his user folder. In the clear it exists only while a call is being made (keydoor.mjs). list() never contains one.
import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import { SERVICES, checkAddress, cleanKey, cleanName, isService } from './services.mjs';

export const MAX_SERVICES = 12;
const ID = /^(?:svc|here)-[a-z0-9]{12}$/;
// here-...: a program on this laptop. The backend reads that from the id too, so it is part of the name and not a flag that can be lost.
const newId = (local) => `${local ? 'here' : 'svc'}-${randomBytes(6).toString('hex')}`;

function readFile(file, log) {
  let text;
  try { text = fs.readFileSync(file, 'utf8'); } catch { return []; } // nothing connected yet
  try {
    const { services } = JSON.parse(text);
    return services.filter((s) => ID.test(s?.id) && (isService(s.provider) || (s.provider === 'other' && !checkAddress(s.base).error)) && typeof s.key === 'string')
      .map(({ id, provider, name, base, last4, key }) => ({ id, provider, name: cleanName(name), base: isService(provider) ? SERVICES[provider].base : checkAddress(base).base, last4: String(last4 ?? '').slice(0, 4), key }))
      .slice(0, MAX_SERVICES);
  } catch {
    const aside = `${file}.unreadable-${Date.now()}`;
    try { fs.renameSync(file, aside); } catch { /* then it stays where it is */ }
    log('the file with the connected services could not be read; it was put aside and the services have to be connected again');
    return [];
  }
}

// vault: Electron's safeStorage { isAsyncEncryptionAvailable(), encryptStringAsync(text) -> Buffer, decryptStringAsync(buffer) -> { result, shouldReEncrypt } }
export function createKeyStore({ file, vault, log = () => {} }) {
  let services = readFile(file, log);
  const write = (next) => {
    const tmp = `${file}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify({ version: 1, services: next }, null, 1), { mode: 0o600 });
    fs.renameSync(tmp, file);
    services = next;
  };
  const shown = ({ id, provider, name, base, last4 }) => ({ id, provider, name, last4, base, local: id.startsWith('here-') });
  const lock = async (key) => (await vault.encryptStringAsync(key)).toString('base64');

  return {
    list: () => services.map(shown),
    get: (id) => { const s = services.find((x) => x.id === id); return s ? shown(s) : null; },

    // Who is it that he connects? Checked before he is asked for the key. -> { provider, name, base, local } | { error }
    plan({ provider, address, name } = {}) {
      if (services.length >= MAX_SERVICES) return { error: `${MAX_SERVICES} services are connected already. Remove one first.` };
      if (isService(provider)) return { provider, name: SERVICES[provider].name, base: SERVICES[provider].base, local: false };
      if (provider !== 'other') return { error: 'Jarvis does not know this service.' };
      const where = checkAddress(address);
      return where.error ? where : { provider, name: cleanName(name) || new URL(where.base).host, ...where };
    },

    // key: what he pasted. A program on this laptop may need none. -> { service } | { error }
    async add(plan, key) {
      const again = this.plan({ ...plan, address: plan?.base });
      if (again.error) return again;
      const clean = cleanKey(key);
      if (!clean && !(again.local && !String(key ?? '').trim())) return { error: 'That does not look like a key. Copy it again, all of it, and paste it here.' };
      if (clean && !(await vault.isAsyncEncryptionAvailable())) return { error: "Windows' encryption does not answer, so the key was not kept. Start Jarvis again and try once more." };
      const service = { id: newId(again.local), provider: again.provider, name: again.name, base: again.base, last4: clean ? clean.slice(-4) : '', key: clean ? await lock(clean) : '' };
      write([...services, service]);
      return { service: shown(service) };
    },

    remove(id) {
      if (!services.some((s) => s.id === id)) return false;
      write(services.filter((s) => s.id !== id));
      return true;
    },

    // For the door only. '' = this one needs no key. Throws when Windows cannot open it (another user, another PC).
    async keyOf(id) {
      const s = services.find((x) => x.id === id);
      if (!s) throw new Error('not connected');
      if (!s.key) return '';
      const { result, shouldReEncrypt } = await vault.decryptStringAsync(Buffer.from(s.key, 'base64'));
      if (shouldReEncrypt) try { const key = await lock(result); write(services.map((x) => (x.id === id ? { ...x, key } : x))); } catch (err) { log(`a key could not be locked again: ${err.message}`); }
      return result;
    },
  };
}
