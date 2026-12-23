import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { greeting } from '../lib/character.js';
import MessageList from './MessageList.jsx';
import ChatInput from './ChatInput.jsx';
import StreamingBubble from './StreamingBubble.jsx';

// While an answer is written the view follows it only if the reader is this close to the end.
const FOLLOW_PX = 120;

export default function ChatWindow({
  questions,
  chat,
  onSendMessage,
  isBusy = false,
  stream,
  onStop,
  onBarge,
  layer = null,
  onRetry,
  onContinue,
  onEnsureChat,
  pendingFacts,
  onMemoryChanged,
}) {
  const scrollRef = useRef(null);
  const nearBottomRef = useRef(true);
  const chatKey = chat?.localKey ?? chat?.id;
  const messageCount = chat?.messages?.length ?? 0;
  const lastRole = chat?.messages?.[messageCount - 1]?.role;

  const toBottom = useCallback(() => {
    const el = scrollRef.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: 'auto' });
  }, []);

  const handleScroll = () => {
    const el = scrollRef.current;
    nearBottomRef.current = el.scrollHeight - el.scrollTop - el.clientHeight <= FOLLOW_PX;
  };

  const followStream = useCallback(() => {
    if (nearBottomRef.current) toBottom();
  }, [toBottom]);

  // Another chat, or a stream starting: go to the end.
  useLayoutEffect(() => {
    nearBottomRef.current = true;
    toBottom();
  }, [chatKey, toBottom]);
  useLayoutEffect(() => {
    if (!isBusy) return;
    nearBottomRef.current = true;
    toBottom();
  }, [isBusy, toBottom]);
  // A new message: always for the user's own, otherwise only if they are still at the end.
  useLayoutEffect(() => {
    if (lastRole === 'user' || nearBottomRef.current) toBottom();
  }, [messageCount, lastRole, toBottom]);

  const hasMessages = chat && chat.messages && chat.messages.length > 0;
  const [hello, setHello] = useState({ hi: '', line: '' }); // 1B.12: what he says on an empty page, new for every new chat
  useEffect(() => {
    if (hasMessages || !chatKey) return undefined;
    let live = true;
    greeting().then((g) => { if (live) setHello(g); });
    return () => { live = false; };
  }, [chatKey, hasMessages]);

  return (
    <div className="min-h-0 flex-1 flex flex-col bg-gradient-to-br from-[#050608] via-[#0a0a0a] to-[#050608]">
      <header className="h-14 border-b border-[#1f2933] px-4 md:px-8 flex items-center justify-between glass-effect-strong shadow-elevated animate-fadeIn">
        <div className="flex-1" />
        <div className="flex flex-1 items-center justify-end gap-2 text-xs text-[#e5e7eb]">
          <button
            type="button"
            className="rounded-full border border-[#374151] bg-gradient-to-r from-[#0a0e14] to-[#0f1419] px-3 py-1.5 text-xs text-[#e5e7eb] hover:border-[#22d3ee] hover:shadow-cyan transition-all duration-300 transform hover:scale-105"
          >
            Share
          </button>
          <button
            type="button"
            className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-[#374151] bg-gradient-to-br from-[#1a1f27] to-[#0f1419] text-lg text-[#e5e7eb] hover:border-[#22d3ee] hover:shadow-cyan transition-all duration-300 transform hover:scale-105"
            aria-label="More options"
          >
            ⋯
          </button>
        </div>
      </header>

      <main
        ref={scrollRef}
        onScroll={handleScroll}
        className="flex-1 overflow-y-auto px-4 py-6 md:px-6 md:py-8 bg-gradient-to-b from-[#050608] via-[#0a0a0a] to-[#050608]"
      >
        {chat ? (
          hasMessages ? (
            <>
              <MessageList messages={chat.messages} onRetry={onRetry} onContinue={onContinue} isBusy={isBusy} pendingFacts={pendingFacts} onMemoryChanged={onMemoryChanged} />
              {isBusy && <StreamingBubble key={chatKey} stream={stream} streamKey={chatKey} onGrow={followStream} />}
            </>
          ) : (
            <div className="flex h-full items-center justify-center animate-fadeIn">
              <div className="max-w-xl text-center text-[#6b7280]">
                <h2 className="mb-3 text-3xl font-bold bg-gradient-to-r from-[#22d3ee] to-[#0e7490] bg-clip-text text-transparent animate-shimmer">
                  {hello.hi || 'Start a new chat'}
                </h2>
                <p className="mb-6 min-h-5 text-sm">{hello.line}</p>
                <div className="grid gap-3 text-left text-sm md:grid-cols-2">
                  {[
                    'Explain React hooks like I am a beginner.',
                    'Give me 3 ideas for a weekend project.',
                    'Help me write a short email to my manager.',
                    'Explain what a large language model is.',
                  ].map((prompt, index) => (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() => onSendMessage && onSendMessage(prompt)}
                      className="rounded-xl border border-[#374151] bg-gradient-to-br from-[#0a0e14] to-[#0f1419] px-4 py-3 text-left text-[#e5e7eb] hover:border-[#22d3ee] hover:shadow-cyan hover:scale-[1.02] transition-all duration-300 transform animate-fadeIn cursor-pointer"
                      style={{ animationDelay: `${index * 0.1}s` }}
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )
        ) : (
          <div className="h-full flex items-center justify-center text-[#6b7280] text-sm">
            Select or create a chat from the sidebar to get started.
          </div>
        )}
      </main>

      <footer className="border-t border-[#1f2933] glass-effect-strong backdrop-blur px-4 py-3 md:px-6 shadow-elevated">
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
          autoFocus={true}
          layer={layer}
        />
      </footer>
    </div>
  );
}
