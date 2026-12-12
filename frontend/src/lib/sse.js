// Turns pieces of a server-sent-event stream into (name, data) calls. Pieces may be cut anywhere.
// First draft by a free cloud worker from a plain-language spec; checked by Claude.
export function createSseParser(onEvent) {
  let buffer = '';

  const handle = (frame) => {
    let name = 'message';
    const data = [];
    for (const line of frame.split(/\r?\n/)) {
      if (line.startsWith('event:')) name = line.slice(6).replace(/^ /, '');
      else if (line.startsWith('data:')) data.push(line.slice(5).replace(/^ /, ''));
    }
    if (!data.length) return; // comments (": ping") and empty frames
    let value;
    try {
      value = JSON.parse(data.join('\n'));
    } catch {
      return;
    }
    onEvent(name, value);
  };

  return {
    push(text) {
      buffer += text;
      for (let match = /\r?\n\r?\n/.exec(buffer); match; match = /\r?\n\r?\n/.exec(buffer)) {
        const frame = buffer.slice(0, match.index);
        buffer = buffer.slice(match.index + match[0].length);
        handle(frame);
      }
    },
  };
}
