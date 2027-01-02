// MASTER I 3.3: tells the backend that he is about to ask something, so the model and the work box are ready when he presses Enter. At most every 20 seconds.
// voice: he was called, so the ears and the voice get ready too (at once, whatever came before).
let last = 0;
export function getReady(voice = false) {
  if (!voice && Date.now() - last < 20_000) return;
  last = Date.now();
  fetch(voice ? '/api/ready?voice=1' : '/api/ready', { method: 'POST' }).catch(() => {});
}
