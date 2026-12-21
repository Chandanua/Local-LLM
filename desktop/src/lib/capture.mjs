// The screen capture the backend asks for (see backend/src/screen/bridge.js). Only the pure parts live here; main.mjs does the capturing with
// Electron's desktopCapturer. A request is accepted only from the backend's own stream (loopback, with the token) and only in this shape.
export const MAX_WIDTH = 1280;
export const MAX_MONITOR = 7;

// -> { id, monitor, ocr, maxWidth } or null when the request is not what the backend sends.
export function cleanRequest(data) {
  if (!data || typeof data !== 'object') return null;
  const { id, monitor = 0, ocr = false, maxWidth = MAX_WIDTH } = data;
  if (typeof id !== 'string' || !/^[\w-]{8,64}$/.test(id)) return null;
  if (!Number.isInteger(monitor) || monitor < 0 || monitor > MAX_MONITOR) return null;
  if (typeof ocr !== 'boolean') return null;
  if (!Number.isInteger(maxWidth) || maxWidth < 64) return null;
  return { id, monitor, ocr, maxWidth: Math.min(maxWidth, MAX_WIDTH) };
}

// Monitor 0 is the primary one, the others follow from left to right (the same numbering the tool's card shows).
export function orderDisplays(displays, primaryId) {
  const primary = displays.filter((d) => d.id === primaryId);
  const rest = displays.filter((d) => d.id !== primaryId).sort((a, b) => (a.bounds?.x ?? 0) - (b.bounds?.x ?? 0));
  return [...primary, ...rest];
}

// The size to capture at: the real pixels of the monitor, not the scaled ones.
export const physicalSize = (display) => ({
  width: Math.max(1, Math.round(display.size.width * (display.scaleFactor || 1))),
  height: Math.max(1, Math.round(display.size.height * (display.scaleFactor || 1))),
});

// Which of desktopCapturer's sources is this display. -> source or null (never a guess between several monitors).
export function sourceFor(sources, display, count) {
  const byId = sources.find((s) => String(s.display_id) === String(display.id));
  if (byId) return byId;
  return count === 1 && sources.length === 1 ? sources[0] : null;
}

// The backend lets only a caller with this header (and none of the headers a browser adds) use the capture routes.
export const DESKTOP_HEADER = Object.freeze({ 'x-jarvis-desktop': '1' });

// The full-size picture for reading text, as PNG. A 4K photo can be larger than the backend accepts: then smaller steps, or none (the small JPEG is used).
export function fitPng(image, maxBytes = 9 * 1024 * 1024) {
  let picture = image;
  for (let i = 0; i < 4; i += 1) {
    const png = picture.toPNG();
    if (png.length <= maxBytes) return png;
    picture = picture.resize({ width: Math.round(picture.getSize().width * 0.75), quality: 'best' });
  }
  return null;
}
