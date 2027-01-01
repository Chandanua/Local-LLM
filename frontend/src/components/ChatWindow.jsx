// The chat. One message box for both states: on an empty page it stands in the middle under the ribbon and the greeting, with the first message it glides to the bottom.
// It is never built anew on the way, so the words in it, the files and the voice stay.
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { greeting } from '../lib/character.js';
import Core from '../look/Core.jsx';
import { calm, useLook } from '../look/look.js';
import { Ed } from '../look/parts.jsx';
import MessageList from './MessageList.jsx';
import ChatInput from './ChatInput.jsx';
import StreamingBubble from './StreamingBubble.jsx';

// While an answer is written the view follows it only if the reader is this close to the end.
const FOLLOW_PX = 120;

export default function ChatWindow({
  questions, cards, wantFolder, onFolderTaken, onControl, liveJobs = [], onStopJob, chat, onSendMessage, isBusy = false, stream, onStop, onBarge, layer = null,
  onRetry, onContinue, onEdit, onEnsureChat, pendingFacts, onMemoryChanged, quick = false,
}) {
  const look = useLook();
  const scrollRef = useRef(null);
  const nearBottomRef = useRef(true);
  const chatKey = chat?.localKey ?? chat?.id;
  const messageCount = chat?.messages?.length ?? 0;
  const lastRole = chat?.messages?.[messageCount - 1]?.role;
  const home = messageCount === 0 && !isBusy;

  const toBottom = useCallback(() => {
    const el = scrollRef.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: 'auto' });
  }, []);
  const handleScroll = () => {
    const el = scrollRef.current;
    nearBottomRef.current = el.scrollHeight - el.scrollTop - el.clientHeight <= FOLLOW_PX;
  };
  const followStream = useCallback(() => { if (nearBottomRef.current) toBottom(); }, [toBottom]);

  // Another chat, or a stream starting: go to the end.
  useLayoutEffect(() => { nearBottomRef.current = true; toBottom(); }, [chatKey, toBottom]);
  useLayoutEffect(() => { if (!isBusy) return; nearBottomRef.current = true; toBottom(); }, [isBusy, toBottom]);
  // A new message: always for the user's own, otherwise only if they are still at the end.
  useLayoutEffect(() => { if (lastRole === 'user' || nearBottomRef.current) toBottom(); }, [messageCount, lastRole, toBottom]);

  const [hello, setHello] = useState({ hi: '', line: '' }); // 1B.12: what he says on an empty page, new for every new chat
  useEffect(() => {
    if (!home || !chatKey) return undefined;
    let live = true;
    greeting().then((g) => { if (live) setHello(g); });
    return () => { live = false; };
  }, [chatKey, home]);

  // The message box glides from the place it had to the place it gets (only inside one chat, and not when he wants it calm).
  const under = useRef(null);
  const before = useRef({ home, chatKey, top: 0 });
  useLayoutEffect(() => {
    const el = under.current; if (!el) return;
    const top = el.getBoundingClientRect().top; const was = before.current;
    if (was.home && !home && was.chatKey === chatKey && was.top && !calm()) {
      const zoom = Number.parseFloat(window.getComputedStyle(document.documentElement).zoom) || 1;
      el.animate([{ transform: `translateY(${(was.top - top) / zoom}px)` }, { transform: 'none' }], { duration: 620, easing: 'cubic-bezier(.2,1.15,.32,1)' });
    }
    before.current = { home, chatKey, top };
  });

  return (
    <div className={home ? 'home' : 'talk'}>
      {home ? (
        <div className="hello" key="hello">
          {look.ribbon && <Core data-ed="core" size={quick ? 110 : 190} strands={9} />}
          {!look.hide.includes('greeting') && <Ed as="h1" id="hi">{look.greeting || hello.hi || 'Hello'}</Ed>}
          {!look.hide.includes('greeting') && hello.line && <p>{hello.line}</p>}
        </div>
      ) : (
        <div className="stage" key="stage" ref={scrollRef} onScroll={handleScroll}>
          <div className="feed">
            <MessageList messages={chat?.messages ?? []} onRetry={onRetry} onContinue={onContinue} onEdit={onEdit} isBusy={isBusy} pendingFacts={pendingFacts} onMemoryChanged={onMemoryChanged} />
            {liveJobs.map((j) => <StreamingBubble key={j.key} stream={stream} streamKey={j.key} title={j.title} startedAt={j.startedAt} onGrow={followStream} onStop={() => onStopJob(j)} />)}
            {isBusy && <StreamingBubble key={chatKey} stream={stream} streamKey={chatKey} onGrow={followStream} layer={layer ?? 1} />}
          </div>
        </div>
      )}
      <div className="under" key="under" ref={under}>
        {cards}
        <ChatInput
          questions={questions}
          // stays the same when a new chat gets its server id, so attached files are not lost
          key={chat?.localKey ?? chat?.id ?? 'no-chat'}
          onEnsureChat={onEnsureChat}
          onSend={onSendMessage}
          disabled={!chat || isBusy}
          isGenerating={isBusy}
          onStop={onStop}
          onBarge={onBarge}
          lastReply={[...(chat?.messages ?? [])].reverse().find((m) => m.role === 'assistant')?.content ?? ''}
          autoFocus
          layer={layer}
          wantFolder={wantFolder}
          onFolderTaken={onFolderTaken}
          onControl={onControl}
        />
        {!look.hide.includes('note') ? <Ed as="p" id="note" className="note">{look.ai} runs on this laptop and can make mistakes.</Ed> : <p className="note" />}
      </div>
    </div>
  );
}
