// P4.2 card item 7 (book 8.6.1): the profile is a view over confirmed profile facts. profile.json is imported once
// as confirmed facts (provenance user_said: you wrote that file) and is then left where it is, unused.
// GET /api/profile returns the same shape as before; PATCH writes new confirmed facts that supersede the old ones.
import fs from 'node:fs';
import { checkProfilePatch, defaultProfile } from '../profile.js';

// profile field -> fact predicate (subject 'user', kind 'profile')
export const PROFILE_PREDICATES = Object.freeze({
  name: 'name',
  assistantName: 'assistant_name',
  tone: 'preferred_tone',
  style: 'preferred_style',
  role: 'role',
  timezone: 'timezone',
});
export const SYSTEM_PREDICATES = new Set(Object.values(PROFILE_PREDICATES)); // already in the system prompt

export function createProfileView(memory, store, { file, log = console } = {}) {
  // Once: profile.json -> facts. Recorded in imports so a later edit of the file is not imported again by surprise.
  function importFile() {
    if (!file || store.get("SELECT 1 FROM imports WHERE source = 'memory/profile.json'")) return 0;
    let data;
    try {
      const raw = fs.readFileSync(file, 'utf8');
      data = JSON.parse(raw.charCodeAt(0) === 0xfeff ? raw.slice(1) : raw);
    } catch (err) {
      if (err.code !== 'ENOENT') log.warn?.(`[memory] profile.json not imported: ${err.message}`);
      store.run("INSERT OR IGNORE INTO imports (source, kind, item_id, imported_at, note) VALUES ('memory/profile.json', 'profile', NULL, ?, ?)",
        new Date().toISOString(), err.code === 'ENOENT' ? 'no file' : `unreadable: ${err.message}`.slice(0, 200));
      return 0;
    }
    let n = 0;
    store.tx(() => {
      for (const [field, predicate] of Object.entries(PROFILE_PREDICATES)) {
        const value = data?.[field];
        if (typeof value !== 'string' || !value.trim() || checkProfilePatch({ [field]: value }).error) continue;
        const f = memory.addFact({ subject: 'user', predicate, object: value, kind: 'profile', confidence: 1, provenance: 'user_said', status: 'pending', quote: `profile.json ${field}` }, 'import');
        if (!f.skipped) { memory.confirm(f.id, 'import'); n += 1; }
      }
      store.run("INSERT OR IGNORE INTO imports (source, kind, item_id, imported_at, note) VALUES ('memory/profile.json', 'profile', NULL, ?, ?)",
        new Date().toISOString(), `${n} fields`);
    });
    return n;
  }

  // The profile object every prompt reads: live fact values over the defaults; a value that would not pass the
  // PATCH checks (say, a time zone the extractor got wrong) is ignored.
  function get() {
    const values = memory.profileValues();
    const out = defaultProfile();
    for (const [field, predicate] of Object.entries(PROFILE_PREDICATES)) {
      const v = values[predicate];
      if (typeof v === 'string' && !checkProfilePatch({ [field]: v }).error) out[field] = v.trim();
    }
    return out;
  }

  // patch is already checked by checkProfilePatch. Each changed field becomes a confirmed fact (you typed it).
  function update(patch) {
    const current = get();
    for (const [field, value] of Object.entries(patch)) {
      if (current[field] === value) continue;
      const predicate = PROFILE_PREDICATES[field];
      if (!value) {
        const live = memory.listFacts({ status: 'confirmed', kind: 'profile' }).find((f) => f.subject === 'user' && f.predicate === predicate);
        if (live) memory.forget(live.id, 'user');
        continue;
      }
      const f = memory.addFact({ subject: 'user', predicate, object: value, kind: 'profile', confidence: 1, provenance: 'user_said', status: 'pending', quote: 'profile settings', allowRejected: true }, 'user');
      if (!f.skipped) memory.confirm(f.id, 'user');
    }
    return get();
  }

  return { importFile, get, update };
}
