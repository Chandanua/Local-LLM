import { useState } from 'react';
import { formatTimestamp } from '../lib/time.js';

// A chat loaded in full has messages; one from GET /api/chats is a summary with lastMessage (P4.1, L11).
const lastMessageOf = (chat) => (chat.messages?.length ? chat.messages[chat.messages.length - 1] : chat.lastMessage ?? null);

export default function Sidebar({
  chats,
  activeChatId,
  onNewChat,
  onSelectChat,
  onRenameChat,
  onDeleteChat,
  isOpen,
  onToggle,
}) {
  const [searchTerm, setSearchTerm] = useState('');

  const trimmedSearch = searchTerm.trim().toLowerCase();
  const filteredChats = trimmedSearch
    ? chats.filter((chat) => {
      const title = (chat.title || '').toLowerCase();
      const lastMessage = lastMessageOf(chat);
      const lastContent = (lastMessage?.content || '').toLowerCase();

      return (
        title.includes(trimmedSearch) ||
        lastContent.includes(trimmedSearch)
      );
    })
    : chats;

  return (
    <div
      className={`bg-raise flex flex-col border-r border-line shadow-elevated transition-all duration-300 ease-out ${isOpen ? 'w-64' : 'w-14'
        }`}
      style={{
        boxShadow: 'var(--shade)',
      }}
    >
      <div className="bg-raise flex items-center gap-2 px-3 py-3 border-b border-line ">
        <button
          type="button"
          onClick={onToggle}
          className="bg-raise hover:bg-hover inline-flex h-8 w-8 items-center justify-center rounded-lg border border-line text-xs text-ink hover:border-acc hover:shadow-cyan transition-all duration-300 transform hover:scale-105 active:scale-95"
          aria-label={isOpen ? 'Collapse sidebar' : 'Expand sidebar'}
        >
          <span className="text-lg leading-none">≡</span>
        </button>
        {isOpen && (
          <div className="flex-1 animate-fadeIn">
            <h1 className="bg-acc text-on text-sm font-bold tracking-tight bg-clip-text text-transparent">
              Local-LLM
            </h1>
          </div>
        )}
      </div>

      {isOpen ? (
        <>
          <div className="bg-raise px-3 py-3 border-b border-line space-y-2 to-transparent animate-fadeIn">
            <button
              onClick={onNewChat}
              className="bg-acc/15 group flex w-full items-center justify-center gap-2 rounded-3xl px-3 py-2.5 text-sm font-bold text-ink shadow-cyan hover:shadow-cyan transition-all duration-300 transform hover:scale-[1.02] active:scale-95 relative overflow-hidden"
            >
              <div className="absolute inset-0 bg-hover -translate-x-full group-hover:translate-x-full transition-transform duration-700"></div>
              <span className="text-lg leading-none relative z-10">＋</span>
              <span className="relative z-10">New chat</span>
            </button>
            <div className="bg-raise flex w-full items-center gap-2 rounded-xl border border-line px-3 py-2 text-xs text-ink focus-within:border-acc focus-within:shadow-cyan transition-all duration-300">
              <span className="bg-acc/15 h-5 w-5 rounded-full border border-line flex items-center justify-center text-xs">
                🔍
              </span>
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search chats"
                className="flex-1 bg-transparent text-xs placeholder:text-soft focus:outline-none"
              />
            </div>
          </div>

          <div className="flex-1 overflow-y-auto px-2 py-3 space-y-2">
            <p className="px-2 text-xs font-bold uppercase tracking-wider text-soft">
              Your chats
            </p>
            {filteredChats.map((chat) => {
              const lastMessage = lastMessageOf(chat);
              const timeLabel = formatTimestamp(lastMessage?.createdAt);

              return (
                <div key={chat.id} className="group rounded-md">
                  <button
                    onClick={() => onSelectChat(chat.id)}
                    className={`w-full text-left px-3 py-2 rounded-md text-sm transition-colors ${chat.id === activeChatId
                      ? 'bg-hover text-ink'
                      : 'text-ink hover:bg-hover'
                      }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate font-medium text-xs">
                        {chat.title}
                      </span>
                      {timeLabel && (
                        <span className="flex-shrink-0 text-xs text-soft">
                          {timeLabel}
                        </span>
                      )}
                    </div>
                    {lastMessage && (
                      <p className="mt-0.5 text-xs text-soft truncate">
                        {lastMessage.role === 'user' ? 'You: ' : 'AI: '}
                        {lastMessage.content}
                      </p>
                    )}
                  </button>
                  <div className="flex items-center justify-end gap-2 px-3 pb-1 opacity-0 translate-y-[4px] group-hover:opacity-100 group-hover:translate-y-0 transition-all duration-300">
                    <button
                      type="button"
                      onClick={() => onRenameChat && onRenameChat(chat)}
                      className="bg-acc text-on inline-flex h-6 w-6 items-center justify-center rounded-lg text-xs font-bold text-on shadow-cyan hover:shadow-cyan hover:scale-110 active:scale-90 transition-all duration-300"
                      aria-label="Rename chat"
                    >
                      ✎
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteChat && onDeleteChat(chat)}
                      className="bg-raise hover:bg-hover inline-flex h-6 w-6 items-center justify-center rounded-lg border border-line text-xs text-alert hover:text-ink hover:shadow-cyan hover:scale-110 active:scale-90 transition-all duration-300"
                      aria-label="Delete chat"
                    >
                      🗑
                    </button>
                  </div>
                </div>
              );
            })}
            {chats.length === 0 && (
              <p className="text-xs text-soft px-3">No chats yet. Start a new one.</p>
            )}
          </div>
        </>
      ) : (
        <div className="flex-1 flex flex-col items-center gap-2 px-1 py-3">
          <button
            onClick={onNewChat}
            className="bg-acc text-on inline-flex h-10 w-10 items-center justify-center rounded-xl text-xl font-bold leading-none shadow-cyan hover:shadow-cyan hover:scale-110 active:scale-90 transition-all duration-300"
            title="New chat"
          >
            ＋
          </button>
        </div>
      )}
    </div>
  );
}
