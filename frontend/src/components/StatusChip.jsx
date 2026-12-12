// A run status as a small coloured label (P3.4).
import { isActive, statusLabel, statusTone } from '../lib/runs.js';

const TONES = {
  active: 'border-[#155e75] bg-[#083344] text-[#67e8f9]',
  good: 'border-[#166534] bg-[#052e16] text-[#86efac]',
  warn: 'border-[#92400e] bg-[#451a03] text-[#fcd34d]',
  bad: 'border-[#991b1b] bg-[#450a0a] text-[#fca5a5]',
  muted: 'border-[#374151] bg-[#111827] text-[#9ca3af]',
};

export default function StatusChip({ status, small = false }) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border font-medium ${TONES[statusTone(status)]} ${small ? 'px-2 py-0 text-[10px]' : 'px-2.5 py-0.5 text-xs'}`}
    >
      {isActive(status) ? <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-current" aria-hidden="true" /> : null}
      {statusLabel(status)}
    </span>
  );
}
