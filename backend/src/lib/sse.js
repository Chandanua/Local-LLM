// Server-sent events for one response. A comment every 15 s keeps a quiet stream (model still loading) open.
export function openSse(res, { pingMs = 15000 } = {}) {
  res.status(200);
  res.set({
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    'X-Accel-Buffering': 'no',
  });
  res.flushHeaders();

  const write = (text) => {
    if (!res.writableEnded && !res.destroyed) res.write(text);
  };
  const ping = setInterval(() => write(': ping\n\n'), pingMs);

  return {
    send(event, data) {
      write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    },
    close() {
      clearInterval(ping);
      if (!res.writableEnded && !res.destroyed) res.end();
    },
  };
}
