// Reading a finished /api/chat event stream. No side effects, so the unit tests can import it too.

// A whole event stream as [{ event, data }].
export function sseEvents(text) {
  return text.split('\n\n').map((frame) => {
    const event = frame.match(/^event: (.*)$/m)?.[1];
    const data = frame.match(/^data: (.*)$/m)?.[1];
    return event && data ? { event, data: JSON.parse(data) } : null;
  }).filter(Boolean);
}

// /api/chat streams its answer (P2.2): meta fields + reply (all tokens) + done fields, or the error.
export function sseResult(events) {
  const of = (name) => events.find((e) => e.event === name)?.data;
  return {
    ...of('meta'),
    ...of('done'),
    error: of('error'),
    done: Boolean(of('done')),
    reply: events.filter((e) => e.event === 'token').map((e) => e.data.t).join(''),
  };
}
