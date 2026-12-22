// MASTER I 1B: what the page says about brains and money. No React in here, so it can be tested alone.
// Rupees as people write them. The same rule as rupeeText() in backend/src/brain/money.js (a test compares the two).
export function rupees(n) {
  if (n > 0 && n < 0.01) return 'less than ₹0.01';
  return `₹${n >= 10 || Number.isInteger(n) ? Math.round(n) : n.toFixed(2)}`;
}

// "Answered by Claude Opus 5.6, ₹0.42": who wrote it, and what it cost him, also when a paid brain broke off and the laptop finished.
export function answeredBy(brain) {
  if (!brain?.name) return '';
  const paid = brain.cost > 0 ? rupees(brain.cost) : '';
  if (brain.id === 'local') return `Answered at home${paid ? `, after ${paid} for a try that broke off` : ''}`;
  return `Answered by ${brain.name}${paid ? `, ${paid}` : ''}`;
}

// who is asked first in this mode, as things are now: 1 this laptop, 2 a free brain, 3 a service he connected. Without his one yes nothing leaves.
export function firstLayer(data, mode = data.mode) {
  if (data.cloud !== true || mode === 'smart' || mode === 'offline') return 1;
  if (mode === 'online' && data.layer3.services.some((s) => s.on && !s.here && !s.problem)) return 3;
  return data.ready ? 2 : 1;
}
