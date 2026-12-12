// Chat ids are UUIDs; nothing else is ever used to build a file name.
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(id) {
  return typeof id === 'string' && UUID_RE.test(id);
}
