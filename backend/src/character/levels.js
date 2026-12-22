// MASTER I 1B.12: how much his character shows. The facts are the same at every level.
export const LEVELS = Object.freeze(['serious', 'mild', 'spicy', 'savage']);
export const DEFAULT_LEVEL = 'spicy';
// Settings, Character: how the same sentence sounds
export const SAMPLES = Object.freeze({
  serious: 'WhatsApp is open.',
  mild: 'WhatsApp is open. Somebody missed you.',
  spicy: 'WhatsApp is open. Go on, answer them. They saw you online.',
  savage: 'WhatsApp is open. So many unread chats. Popular, or just bad at replying?',
});
export const isLevel = (id) => LEVELS.includes(id);

// Part C, the last line but one of the system prompt. The answers themselves are always written with the serious line, so the facts are the same at
// every level; the joke comes behind them (remark.js) in the tone of the level.
export const TONE = Object.freeze({
  serious: 'Plain and friendly. No jokes.',
  mild: 'Friendly. A small joke now and then.',
  spicy: 'Sarcastic and teasing. Never joke about facts, losses, health or money.',
  savage: 'Roast him like a close friend would. Never about looks, family, faith or health.',
});
