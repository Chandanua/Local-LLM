// What is wrong right now, in one plain sentence: the /api/health body (or null when nobody answered) -> { kind, severity, message, code? } or null when all is well.
export function describeHealth(health) {
  if (!health) return { kind: 'backend', severity: 'error', message: 'I cannot reach my own program. I keep trying. If this stays, quit Jarvis next to the clock and open it again.' };
  if (!health.ollama?.reachable) return { kind: 'brain', severity: 'error', message: 'My brain is off.' };
  if (health.db && !health.db.ok) return { kind: 'disk', severity: 'error', message: 'I cannot write to my data folder, so nothing new is kept. Is the drive full or not connected?' };
  const get = (model) => `docker exec ollama-local ollama pull ${model.name}`;
  if (health.chatModel && !health.chatModel.present) return { kind: 'model', severity: 'error', message: `My brain runs, but the model ${health.chatModel.name} is not on this laptop. This gets it:`, code: get(health.chatModel) };
  if (health.embedModel && !health.embedModel.present) return { kind: 'files', severity: 'warning', message: 'I cannot search in your files yet, one small model is missing. This gets it:', code: get(health.embedModel) };
  if (health.box === 'down') return { kind: 'box', severity: 'warning', message: 'My work box (the Linux part of Windows) does not answer. I can talk, but I cannot make Word, Excel, PowerPoint or PDF files or run programs. Restart the PC and start Docker as always.' };
  return null;
}

// What the strip says about the brain: before his click, while it starts, and when it did not come up.
export const brainWords = (step, canStart) => (step === 'starting' ? 'My brain is starting. This takes a minute or two, I go on by myself.'
  : step === 'late' ? 'My brain did not come up. Quit Docker Desktop next to the clock and try once more. If that does not help, restart the PC.'
    : canStart ? 'My brain is off.' : 'My brain is off. Start Docker Desktop, then I go on by myself.');
