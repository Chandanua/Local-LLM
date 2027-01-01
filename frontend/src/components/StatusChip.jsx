// A run status as a small coloured label (P3.4).
import { isActive, statusLabel, statusTone } from '../lib/runs.js';

export default function StatusChip({ status, small = false }) {
  return <span className={`badge ${statusTone(status)}${small ? ' small' : ''}`}>{isActive(status) && <i aria-hidden="true" />}{statusLabel(status)}</span>;
}
