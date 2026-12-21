// P5.5: quiet hours (default 22:00-08:00, in the owner's time zone). During them notifications are not shown; they are kept and read out in the
// next briefing. The window may cross midnight. Reminders you asked for at a time (urgent: true) are never held.
import { zonedParts } from './when.js';

export const DEFAULT_QUIET = Object.freeze({ enabled: true, start: '22:00', end: '08:00' });
const CLOCK = /^([01]\d|2[0-3]):([0-5]\d)$/;
const minutes = (hhmm) => { const m = CLOCK.exec(hhmm); return m ? Number(m[1]) * 60 + Number(m[2]) : null; };

// -> { quiet: { enabled, start, end } } or { error }
export function normalizeQuiet(input) {
  if (input === null || typeof input !== 'object' || Array.isArray(input)) return { error: 'quietHours must be { enabled, start, end }' };
  const out = { ...DEFAULT_QUIET, ...input };
  if (typeof out.enabled !== 'boolean') return { error: 'quietHours.enabled must be true or false' };
  for (const k of ['start', 'end']) if (typeof out[k] !== 'string' || minutes(out[k]) === null) return { error: `quietHours.${k} must be a time like 22:00` };
  if (out.start === out.end) return { error: 'quietHours.start and quietHours.end must differ (to switch quiet hours off, set enabled to false)' };
  return { quiet: { enabled: out.enabled, start: out.start, end: out.end } };
}

export function isQuiet(ms, tz, quiet = DEFAULT_QUIET) {
  if (!quiet?.enabled) return false;
  const p = zonedParts(ms, tz);
  const now = p.h * 60 + p.mi;
  const a = minutes(quiet.start);
  const b = minutes(quiet.end);
  if (a === null || b === null || a === b) return false;
  return a < b ? now >= a && now < b : now >= a || now < b;
}

// Minutes since the quiet window last ended (0 inside it), or null when quiet hours are off.
export function minutesSinceQuietEnd(ms, tz, quiet = DEFAULT_QUIET) {
  if (!quiet?.enabled || isQuiet(ms, tz, quiet)) return quiet?.enabled ? 0 : null;
  const p = zonedParts(ms, tz);
  const now = p.h * 60 + p.mi;
  const b = minutes(quiet.end);
  return (now - b + 1440) % 1440;
}
