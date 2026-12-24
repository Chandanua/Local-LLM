// TEACH 3.2: what he taught Jarvis. One folder per skill in the data folder (skills/<name>/), his rules in _rules.json, and before every change a copy of how it was:
// Undo and "back to this one" bring the very same bytes back. Nothing is deleted: what he forgets lies 30 days in _forgotten.
import fs from 'node:fs';
import path from 'node:path';

export const NAME = /^(?!.*--)[a-z0-9](?:[a-z0-9-]{0,62}[a-z0-9])?$/; // agentskills.io/specification
export const KEEP = 20; export const DAYS = 30; export const MOST_RULES = 12;
const RULES = '_rules'; const VERSIONS = '_versions'; const FORGOTTEN = '_forgotten';
const inside = (dir, file) => { const at = path.resolve(dir, file); if (!at.startsWith(path.resolve(dir) + path.sep)) throw new Error(`${file} lies outside the folder of the skill`); return at; };
export const nameFor = (words) => String(words).toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40).replace(/-+$/, '') || 'skill';

export function createStore({ dir, now = () => new Date(), log = () => {} }) {
  const at = (...p) => path.join(dir, ...p); const rulesFile = at(`${RULES}.json`);
  const place = (what) => (what === RULES ? rulesFile : at(what));
  const stampOf = () => now().toISOString().replace(/[:.]/g, '-');
  const copy = (from, to) => fs.cpSync(from, to, { recursive: true, errorOnExist: true });
  const heads = (what) => { try { return fs.readdirSync(at(VERSIONS, what)).sort(); } catch { return []; } };

  // The state before a change -> its number. none: there was nothing yet
  function before(what, why) {
    const name = `${stampOf()}-${String(heads(what).length ? Number(heads(what).at(-1).slice(-4)) + 1 : 1).padStart(4, '0')}`; const to = at(VERSIONS, what, name);
    fs.mkdirSync(to, { recursive: true }); const was = place(what); const there = fs.existsSync(was);
    if (there) copy(was, path.join(to, 'was')); fs.writeFileSync(path.join(to, 'why.json'), JSON.stringify({ why, at: now().toISOString(), none: !there }));
    for (const old of heads(what).slice(0, -KEEP)) fs.rmSync(at(VERSIONS, what, old), { recursive: true, force: true }); // only copies that this file made
    return `${what}/${name}`;
  }
  const put = (what, from) => { // the new state lies complete beside the old one before they change places
    const to = place(what); const old = `${to}.old`; fs.rmSync(old, { recursive: true, force: true });
    if (fs.existsSync(to)) fs.renameSync(to, old); if (from) fs.renameSync(from, to); fs.rmSync(old, { recursive: true, force: true });
  };
  function restore(id) { // -> true, or false when this version is gone
    const [what, version] = String(id).split('/'); if ((what !== RULES && !NAME.test(what)) || !/^[\dTZ-]+$/.test(version ?? '')) return false;
    const from = at(VERSIONS, what, version); let info; try { info = JSON.parse(fs.readFileSync(path.join(from, 'why.json'), 'utf8')); } catch { return false; }
    if (info.none) { put(what, null); return true; }
    const tmp = `${place(what)}.new`; fs.rmSync(tmp, { recursive: true, force: true }); copy(path.join(from, 'was'), tmp); put(what, tmp); return true;
  }

  // ---- rules: { id, for: 'all' or the name of a skill, only: [words], text, from, at }
  const rules = () => { try { const r = JSON.parse(fs.readFileSync(rulesFile, 'utf8')).rules; return Array.isArray(r) ? r : []; } catch { return []; } };
  function setRules(list, why) {
    const undo = before(RULES, why); const tmp = `${rulesFile}.new`; fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(tmp, `${JSON.stringify({ rules: list }, null, 1)}\n`); put(RULES, tmp); return undo;
  }

  // ---- skills. files: { 'SKILL.md': text or Buffer, ... }; what is not named stays as it is, null takes a file out
  const has = (name) => NAME.test(name) && fs.existsSync(at(name, 'SKILL.md'));
  const read = (name, file) => { try { return fs.readFileSync(inside(at(name), file), 'utf8'); } catch { return null; } };
  function save(name, files, why) {
    if (!NAME.test(name)) throw new Error(`"${name}" is no name for a skill`);
    const tmp = `${at(name)}.new`; for (const f of Object.keys(files)) inside(tmp, f);
    fs.rmSync(tmp, { recursive: true, force: true }); fs.mkdirSync(tmp, { recursive: true }); if (fs.existsSync(at(name))) copy(at(name), tmp);
    for (const [f, v] of Object.entries(files)) { const to = inside(tmp, f); if (v === null) fs.rmSync(to, { recursive: true, force: true }); else { fs.mkdirSync(path.dirname(to), { recursive: true }); fs.writeFileSync(to, v); } }
    if (!fs.existsSync(path.join(tmp, 'SKILL.md'))) { fs.rmSync(tmp, { recursive: true, force: true }); throw new Error('a skill needs its SKILL.md'); }
    const undo = before(name, why); put(name, tmp); return undo;
  }
  const names = () => { try { return fs.readdirSync(dir, { withFileTypes: true }).filter((d) => d.isDirectory() && has(d.name)).map((d) => d.name).sort(); } catch { return []; } };
  function forget(name, why = 'forgotten') { if (!has(name)) return null; const undo = before(name, why); fs.mkdirSync(at(FORGOTTEN), { recursive: true }); fs.renameSync(at(name), at(FORGOTTEN, `${stampOf()}_${name}`)); return undo; }
  function clean() { // what he forgot more than 30 days ago
    for (const d of fs.existsSync(at(FORGOTTEN)) ? fs.readdirSync(at(FORGOTTEN)) : []) {
      const m = /^(\d{4}-\d\d-\d\d)T/.exec(d); if (m && now() - new Date(m[1]) > (DAYS + 1) * 86400000) { fs.rmSync(at(FORGOTTEN, d), { recursive: true, force: true }); log(`[teach] gone after ${DAYS} days: ${d}`); }
    }
  }
  const versions = (what) => heads(what).toReversed().map((v) => { try { const { why, at: when, none } = JSON.parse(fs.readFileSync(at(VERSIONS, what, v, 'why.json'), 'utf8')); return none ? null : { id: `${what}/${v}`, why, at: when }; } catch { return null; } }).filter(Boolean);
  // "back to this one" is a change like any other: it can be undone too
  const back = (id) => { const [what] = String(id).split('/'); const now1 = before(what, 'back to an older version'); return restore(id) ? now1 : null; };
  return { rules, setRules, names, has, read, folder: (name) => (has(name) ? at(name) : null), save, forget, versions, back, undo: restore, clean, RULES };
}
