import { Fragment } from 'react';
import MemoryChips from './MemoryChips.jsx';
import MessageBubble from './MessageBubble.jsx';

// P4.2: a pending fact's chip goes under the first reply after the message it was taken from; a fact without a
// source message goes under the last reply.
function chipsByMessage(messages, facts = []) {
  const out = new Map();
  const lastReply = [...messages].reverse().find((m) => m.role === 'assistant');
  for (const f of facts) {
    const at = f.sourceMessageId ? messages.findIndex((m) => m.id === f.sourceMessageId) : -1;
    const reply = (at >= 0 ? messages.slice(at + 1).find((m) => m.role === 'assistant') : null) ?? lastReply;
    if (!reply) continue;
    out.set(reply.id, [...(out.get(reply.id) ?? []), f]);
  }
  return out;
}

// onEdit(message, words): the newest message of his own goes out again with other words (or, for "try again", with the same).
// A message that is being replaced (`leaving`) is already out of sight; if the server keeps it, it comes back.
export default function MessageList({ messages: all, onRetry, onContinue, onEdit, isBusy = false, pendingFacts, onMemoryChanged }) {
  const messages = all.filter((m) => !m.leaving);
  const chips = chipsByMessage(messages, pendingFacts);
  const own = messages.findLast((m) => m.role === 'user');
  const last = messages.at(-1);
  const calmNow = !isBusy;
  return messages.map((m) => (
    <Fragment key={m.id}>
      <MessageBubble
        message={m}
        newest={m === last && calmNow}
        isNew={m === last && m.fresh}
        // Retry only on the newest message, so a retried message keeps its place in the history.
        onRetry={m === last && calmNow ? onRetry : undefined}
        onContinue={m === last && calmNow ? onContinue : undefined}
        onEdit={m === own && calmNow ? onEdit : undefined}
        onAgain={m === last && own && calmNow && onEdit ? () => onEdit(own, own.content) : undefined}
      />
      <MemoryChips facts={chips.get(m.id)} onChanged={onMemoryChanged} />
    </Fragment>
  ));
}
