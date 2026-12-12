// The owner's profile: <DATA_DIR>\memory\profile.json (P2.5). It is read for every message, so a change
// applies at once. A damaged file is never overwritten.
import fs from 'node:fs';
import path from 'node:path';
import { writeFileAtomic } from './lib/fsSafe.js';

// Longest value accepted for each field. style and role are kept for later; no prompt uses them yet.
export const PROFILE_FIELDS = Object.freeze({
  name: 60,
  assistantName: 40,
  tone: 300,
  style: 300,
  role: 300,
  timezone: 60,
});
const MAY_BE_EMPTY = new Set(['style', 'role']);

const systemTimeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';

export const defaultProfile = () => ({
  name: 'the user',
  assistantName: 'Jarvis',
  tone: 'smart, calm, practical, a little playful when it fits',
  style: 'clean, minimal, practical answers',
  role: '',
  timezone: systemTimeZone(),
});

function isTimeZone(value) {
  try {
    new Intl.DateTimeFormat('en-GB', { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

// Why a value cannot be used, or null when it can.
function problem(field, value) {
  if (typeof value !== 'string') return 'must be text';
  // eslint-disable-next-line no-control-regex -- line breaks would let a value add lines to the system prompt
  if (/[\u0000-\u001f\u007f\u2028\u2029]/.test(value)) return 'must be a single line';
  if (value.length > PROFILE_FIELDS[field]) return `is longer than ${PROFILE_FIELDS[field]} characters`;
  if (!value.trim() && !MAY_BE_EMPTY.has(field)) return 'must not be empty';
  if (field === 'timezone' && !isTimeZone(value.trim())) return 'is not a known time zone (for example Asia/Kolkata)';
  return null;
}

// { patch } with trimmed values, or { error } naming the first field that is wrong.
export function checkProfilePatch(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return { error: 'Expected a JSON object' };
  // express leaves the body as {} when the request is not sent as JSON, so an empty one is a mistake, not a no-op.
  if (!Object.keys(body).length) return { error: 'Send a JSON object with at least one field (Content-Type: application/json)' };
  const patch = {};
  for (const [field, value] of Object.entries(body)) {
    if (!Object.hasOwn(PROFILE_FIELDS, field)) {
      return { error: `Unknown field "${field.slice(0, 40)}". Known: ${Object.keys(PROFILE_FIELDS).join(', ')}` };
    }
    const why = problem(field, value);
    if (why) return { error: `${field} ${why}` };
    patch[field] = value.trim();
  }
  return { patch };
}

export function createProfileStore(file) {
  // undefined: no file. Throws when the file is there but cannot be used.
  const readRaw = () => {
    let text;
    try {
      text = fs.readFileSync(file, 'utf8');
    } catch (err) {
      if (err.code === 'ENOENT') return undefined;
      throw err;
    }
    const data = JSON.parse(text.replace(/^\uFEFF/, ''));
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('not a profile object');
    return data;
  };

  const write = (data) => {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    writeFileAtomic(file, JSON.stringify(data, null, 2));
  };

  let warned = false;

  // The defaults, overridden by every field of the file that is usable.
  function get() {
    const profile = defaultProfile();
    let data;
    try {
      data = readRaw();
      warned = false;
    } catch (err) {
      if (!warned) console.error(`[profile] ${file} cannot be used, using defaults:`, err.message);
      warned = true;
    }
    for (const field of Object.keys(PROFILE_FIELDS)) {
      const value = data?.[field];
      if (value !== undefined && !problem(field, value)) profile[field] = value.trim();
    }
    return profile;
  }

  // Fields this module does not know stay in the file.
  function update(patch) {
    let data;
    try {
      data = readRaw() ?? {};
      write({ ...data, ...patch });
    } catch (err) {
      console.error('[profile] could not save', err);
      throw Object.assign(new Error('The profile could not be saved (is profile.json damaged?)', { cause: err }), {
        status: 500,
        code: 'PERSISTENCE',
        expose: true,
      });
    }
    return get();
  }

  // First start: write the defaults so there is a file to edit.
  function ensure() {
    try {
      if (!fs.existsSync(file)) {
        write(defaultProfile());
        console.log(`[profile] created ${file}`);
      }
    } catch (err) {
      console.error('[profile] could not create the profile file', err);
    }
  }

  return { get, update, ensure };
}
