// A run status as a small coloured label (P3.4).
import { isActive, statusLabel, statusTone } from '../lib/runs.js';

const TONES = {
  active: 'border-acc/30 bg-acc/15 text-acc',
  good: 'border-good/40 bg-good/10 text-good',
  warn: 'border-warn/40 bg-warn/10 text-warn',
  bad: 'border-alert/60 bg-alert/10 text-alert',
  muted: 'border-line bg-hover text-soft',
};

export default function StatusChip({ status, small = false }) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border font-medium ${TONES[statusTone(status)]} ${small ? 'px-2 py-0 text-xs' : 'px-2.5 py-0.5 text-xs'}`}
    >
      {isActive(status) ? <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-current" aria-hidden="true" /> : null}
      {statusLabel(status)}
    </span>
  );
}
