import { useEffect, useState } from 'react';
import StatusBanner from './StatusBanner.jsx';

const POLL_MS = 30000;

// Turns the /api/health body into one plain sentence, or null when everything the chat needs is there.
export function describeHealth(health) {
  if (!health) return { severity: 'error', message: 'Cannot reach the backend - is it running?' };
  if (!health.ollama?.reachable) return { severity: 'error', message: 'Ollama is not running' };

  const chat = health.chatModel;
  if (chat && !chat.present) {
    return { severity: 'error', message: `Model ${chat.name} is missing - run: ollama pull ${chat.name}` };
  }
  const embed = health.embedModel;
  if (embed && !embed.present) {
    return { severity: 'warning', message: `Model ${embed.name} is missing - run: ollama pull ${embed.name} (needed for attachments)` };
  }
  if (health.db && !health.db.ok) {
    return { severity: 'error', message: 'The data folder is not writable - chats cannot be saved' };
  }
  return null;
}

export default function HealthBanner() {
  const [problem, setProblem] = useState(null);

  useEffect(() => {
    let stopped = false;

    const check = async () => {
      let health = null;
      try {
        const res = await fetch('/api/health');
        if (res.ok) health = await res.json();
      } catch {
        // backend not reachable
      }
      if (!stopped) setProblem(describeHealth(health));
    };

    check();
    const timer = setInterval(check, POLL_MS);
    return () => {
      stopped = true;
      clearInterval(timer);
    };
  }, []);

  return <StatusBanner message={problem?.message} severity={problem?.severity} />;
}
