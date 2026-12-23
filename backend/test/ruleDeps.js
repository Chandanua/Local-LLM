// What a run service needs to decide (I2): Control with its own saved setting, and the locks. levels: { line: 0|1|2 } on top of Free.
import { createControl } from '../src/permissions/control.js';
import { createLocks } from '../src/permissions/locks.js';

export function ruleDeps({ levels = {} } = {}) {
  let saved;
  const control = createControl({ get: () => saved, set: (v) => { saved = v; }, log: { warn() {} } });
  for (const [id, level] of Object.entries(levels)) if (!control.apply({ id, level }).ok) throw new Error(`no such level: ${id} ${level}`);
  return { control, locks: createLocks({}) };
}
