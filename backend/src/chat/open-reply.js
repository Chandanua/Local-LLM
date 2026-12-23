// I1: the answer to "open X", written by code from the tool result. "is open" only after its window was seen.
export function openReply(asked, r) {
  if (r.ok && r.result?.opened && r.result.others?.length) return `${r.result.name} is ${r.result.already ? 'in front now' : 'open'}. ${r.result.others.join(' and ')} would fit too; I took the one you used last.`;
  if (r.ok && r.result?.opened) return r.result.already ? `${r.result.name} was already open. It is in front now.` : `${r.result.name} is open.`;
  const err = r.result?.error;
  const close = (r.result?.candidates ?? err?.candidates ?? []).filter(Boolean);
  switch (err?.code) {
    case 'NOT_FOUND': return `I found no app called ${asked} in your Start menu, so I opened nothing.${close.length ? ` Did you mean ${close[0]}?` : ''}`;
    case 'AMBIGUOUS': return `I opened nothing yet: ${close.join(' and ')} both fit. Say the full name of the one you want.`;
    case 'NO_WINDOW': return err.message;
    default: return `I could not open ${asked}: ${typeof err === 'string' ? err : err?.message ?? 'Windows gave no reason'}.`.replace(/\.\.$/, '.');
  }
}
