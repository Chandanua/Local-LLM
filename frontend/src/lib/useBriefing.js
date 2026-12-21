/* global EventSource */
// P5.5: two small jobs for the page. (1) Tell the backend, once a minute, that you are looking at this window: a briefing is read out only
// when this was true in the last 10 minutes ("at the desk"). (2) Listen (passively: it shows nothing, the desktop shell or the Windows toast
// does that) for a notification that carries text to speak, and say it when "Read replies aloud" is on.
import { useEffect, useRef } from 'react';

export const PRESENCE_EVERY_MS = 60_000;

// A notification item from the stream -> the text to say, or '' (speech off, nothing to say, or the page is not in front)
export function textToSpeak(item, { speechOn }) {
  if (!speechOn || !item || typeof item.speak !== 'string') return '';
  return item.speak.trim();
}

export function useBriefingVoice(speech, enabled = true) {
  const speechRef = useRef(speech);
  speechRef.current = speech;
  useEffect(() => {
    if (!enabled || typeof document === 'undefined') return undefined;
    const ping = () => {
      if (document.visibilityState === 'visible' && document.hasFocus()) fetch('/api/presence', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ focused: true }) }).catch(() => {});
    };
    ping();
    const timer = setInterval(ping, PRESENCE_EVERY_MS);
    window.addEventListener('focus', ping);
    return () => { clearInterval(timer); window.removeEventListener('focus', ping); };
  }, [enabled]);

  useEffect(() => {
    if (!enabled || typeof EventSource === 'undefined') return undefined;
    const source = new EventSource('/api/notifications/stream?passive=1');
    source.addEventListener('notification', (event) => {
      let item = null;
      try { item = JSON.parse(event.data); } catch { return; }
      const text = textToSpeak(item, { speechOn: speechRef.current.on });
      if (text) speechRef.current.say(text);
    });
    return () => source.close();
  }, [enabled]);
}
