// One file to another folder of his. To another drive: copied, compared, and only then taken away here.
import { createHash } from 'node:crypto';
import fs from 'node:fs';

const fsp = fs.promises;
const hashOf = (file) => new Promise((done, no) => { const h = createHash('sha256'); fs.createReadStream(file).on('error', no).on('data', (d) => h.update(d)).on('end', () => done(h.digest('hex'))); });

// The time of the last change stays, for that is how Undo knows it again.
export async function carry(from, to, { copy = false } = {}) {
  if (!copy) { try { await fsp.rename(from, to); return; } catch (err) { if (err.code !== 'EXDEV') throw err; } }
  const s = await fsp.stat(from); await fsp.copyFile(from, to, fs.constants.COPYFILE_EXCL);
  try { await fsp.utimes(to, s.atimeMs / 1000, s.mtimeMs / 1000); if (!copy && await hashOf(from) !== await hashOf(to)) throw new Error('the copy is not the same'); } catch (err) { await fsp.unlink(to); throw err; }
  if (!copy) await fsp.unlink(from);
}
