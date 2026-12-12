// Chat title from the first message (audit L28): no sentence splitting, first six words, max 60 characters.
// First draft by a free cloud worker from a plain-language spec; checked and adjusted by Claude.
const MAX_WORDS = 6;
const MAX_CHARS = 60;

export function makeChatTitle(message) {
  if (typeof message !== 'string') return 'New chat';

  // The app puts an "Attachments:" list in front of the question; the title should be the question.
  let text = message.trim().replace(/^Attachments:\r?\n(?:\d+\.[^\n]*\n)+\s*\n/, '');
  text = text.trim().replace(/^(?:[-*•]|#{1,6}|\d+[.)])\s+/, ''); // one leading list or heading marker
  const words = text.split(/\s+/).filter(Boolean);
  if (!words.length) return 'New chat';

  let chars = Array.from(words.slice(0, MAX_WORDS).join(' ')); // by character, so an emoji is never cut in half
  if (chars.length > MAX_CHARS) {
    chars = Array.from(`${chars.slice(0, MAX_CHARS - 1).join('').trimEnd()}…`);
  }
  chars[0] = chars[0].toUpperCase();
  return chars.join('');
}
