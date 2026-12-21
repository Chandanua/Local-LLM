// Turns pieces of a server-sent-event stream into (name, data) calls. Pieces may be cut anywhere. Same rules as the frontend parser.
export function createSseParser(onEvent) {
  let buffer = '';
  const handle = (frame) => {
    let name = 'message';
    const data = [];
    for (const line of frame.split(/\r?\n/)) {
      if (line.startsWith('event:')) name = line.slice(6).replace(/^ /, '');
      else if (line.startsWith('data:')) data.push(line.slice(5).replace(/^ /, ''));
    }
    if (!data.length) return;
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
      if (buffer.length > 1_000_000) buffer = ''; // a stream without frame ends must not grow forever
      for (let m = /\r?\n\r?\n/.exec(buffer); m; m = /\r?\n\r?\n/.exec(buffer)) {
        const frame = buffer.slice(0, m.index);
        buffer = buffer.slice(m.index + m[0].length);
        handle(frame);
      }
    },
  };
}
