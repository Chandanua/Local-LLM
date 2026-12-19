import MessageBubble from './MessageBubble.jsx';
import MemoryChips from './MemoryChips.jsx';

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

export default function MessageList({ messages, onRetry, onContinue, isBusy = false, pendingFacts, onMemoryChanged }) {
  const chips = chipsByMessage(messages, pendingFacts);
  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-4">
      {messages.map((msg, index) => {
        const previous = index > 0 ? messages[index - 1] : null;
        const next = index < messages.length - 1 ? messages[index + 1] : null;
        const isFirstInGroup = !previous || previous.role !== msg.role;
        const isLastInGroup = !next || next.role !== msg.role;

        return (
          <div key={msg.id} className="flex flex-col gap-2">
          <div
            className={msg.role === 'user' ? 'flex justify-end' : 'flex justify-start'}
          >
            <MessageBubble
              message={msg}
              isFirstInGroup={isFirstInGroup}
              showTimestamp={isLastInGroup}
              // Retry only on the newest message, so a retried message keeps its place in the history.
              onRetry={!next && !isBusy ? onRetry : undefined}
              onContinue={!next && !isBusy ? onContinue : undefined}
            />
          </div>
          <MemoryChips facts={chips.get(msg.id)} onChanged={onMemoryChanged} />
          </div>
        );
      })}
    </div>
  );
}
