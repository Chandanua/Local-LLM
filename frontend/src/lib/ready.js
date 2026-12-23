// MASTER I 3.3: tells the backend that he is about to ask something, so the model and the work box are ready when he presses Enter. At most every 20 seconds.
let last = 0;
export function getReady() {
  if (Date.now() - last < 20_000) return;
  last = Date.now();
  fetch('/api/ready', { method: 'POST' }).catch(() => {});
}
