import { useEffect, useRef, useState } from 'react';
import Sidebar from './components/Sidebar.jsx';
import ChatWindow from './components/ChatWindow.jsx';
import HealthBanner from './components/HealthBanner.jsx';
import { readApiError } from './lib/apiError.js';

function App() {
  const [chats, setChats] = useState([]);
  const [activeChatId, setActiveChatId] = useState(null);
  const [draftChat, setDraftChat] = useState(null);
  const [waitingChatId, setWaitingChatId] = useState(null);
  const [typingOutChatId, setTypingOutChatId] = useState(null);
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  // Persona is remembered per chat (audit H7); unknown chats use dev_buddy.
  const [modeByChat, setModeByChat] = useState({});
  const typingTimerRef = useRef(null);

  const generateClientChatId = () => {
    try {
      if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
        return crypto.randomUUID();
      }
    } catch (err) {
    }

    // Fallback must still be UUID-shaped: the backend rejects any other chat id (P1.1).
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
      const r = (Math.random() * 16) | 0;
      return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
    });
  };

  useEffect(() => {
    let cancelled = false;

    const loadChatsAndStartNew = async () => {
      try {
        const res = await fetch('/api/chats');
        if (res.ok) {
          const data = await res.json();
          // Loading never deletes anything (audit M6): only the user's Delete button does.
          if (!cancelled && Array.isArray(data)) {
            setChats(data);
          }
        }
      } catch (err) {
        if (typeof console !== 'undefined') {
          console.error('Failed to load chats', err);
        }
      }

      if (cancelled) {
        return;
      }

      try {
        await fetch('/api/chat/reset', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
      } catch (err) {
      }

      setActiveChatId(null);
      setDraftChat({
        id: generateClientChatId(),
        title: 'New chat',
        messages: [],
      });
    };

    loadChatsAndStartNew();

    return () => {
      cancelled = true;
    };
  }, []);

  const stopTypingOut = () => {
    if (typingTimerRef.current) {
      clearInterval(typingTimerRef.current);
      typingTimerRef.current = null;
    }
    setTypingOutChatId(null);
  };

  const handleNewChat = async () => {
    setWaitingChatId(null);
    stopTypingOut();

    try {
      await fetch('/api/chat/reset', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
    } catch (err) {
    }

    setActiveChatId(null);
    setDraftChat({
      id: generateClientChatId(),
      title: 'New chat',
      messages: [],
    });
  };

  const handleRenameChat = async (chat) => {
    if (!chat || !chat.id) return;

    const currentTitle = typeof chat.title === 'string' ? chat.title : '';
    // Simple prompt-based rename to keep UI minimal
    const nextTitle = window.prompt('Rename chat', currentTitle);
    if (nextTitle == null) return;
    const trimmed = nextTitle.trim();
    if (!trimmed || trimmed === currentTitle) return;

    try {
      const res = await fetch(`/api/chats/${encodeURIComponent(chat.id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: trimmed }),
      });

      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }

      const updated = await res.json();
      if (!updated || !updated.id) return;

      setChats((prev) =>
        prev.map((c) =>
          c.id === updated.id
            ? {
                ...c,
                title: typeof updated.title === 'string' && updated.title
                  ? updated.title
                  : c.title,
                updatedAt: updated.updatedAt ?? c.updatedAt,
              }
            : c
        )
      );
    } catch (err) {
      if (typeof console !== 'undefined') {
        console.error('Failed to rename chat', err);
      }
    }
  };

  const handleDeleteChat = async (chat) => {
    if (!chat || !chat.id) return;

    const confirmed = window.confirm('Delete this chat from history?');
    if (!confirmed) return;

    try {
      const res = await fetch(`/api/chats/${encodeURIComponent(chat.id)}`, {
        method: 'DELETE',
      });

      if (!res.ok && res.status !== 404 && res.status !== 204) {
        throw new Error(`HTTP ${res.status}`);
      }

      setChats((prev) => {
        const filtered = prev.filter((c) => c.id !== chat.id);

        // If we just deleted the active chat, pick a new one if available
        if (activeChatId === chat.id) {
          const fallback = filtered[0]?.id ?? null;
          setActiveChatId(fallback);
        }

        return filtered;
      });

      setWaitingChatId((current) => (current === chat.id ? null : current));
      setTypingOutChatId((current) => (current === chat.id ? null : current));
    } catch (err) {
      if (typeof console !== 'undefined') {
        console.error('Failed to delete chat', err);
      }
    }
  };

  const handleSelectChat = async (id) => {
    setDraftChat(null);
    setActiveChatId(id);
    setWaitingChatId(null);
    stopTypingOut();

    try {
      const res = await fetch(`/api/chats/${encodeURIComponent(id)}`);
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }

      const chat = await res.json();
      if (!chat || !chat.id) return;

      setChats((prev) => {
        const others = prev.filter((c) => c.id !== chat.id);
        return [chat, ...others];
      });
    } catch (err) {
      if (typeof console !== 'undefined') {
        console.error('Failed to load chat', err);
      }
    }
  };

  const typeOutAssistantReply = (chatId, replyText, extra = {}) => {
    stopTypingOut();

    const messageId = (Date.now() + 1).toString();
    const createdAt = new Date().toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
    });

    setChats((prev) =>
      prev.map((chat) =>
        chat.id === chatId
          ? {
              ...chat,
              messages: [
                ...(Array.isArray(chat.messages) ? chat.messages : []),
                {
                  id: messageId,
                  role: 'assistant',
                  content: '',
                  createdAt,
                  ...extra,
                },
              ],
            }
          : chat
      )
    );

    setTypingOutChatId(chatId);

    const CHARS_PER_TICK = 2;
    const TICK_MS = 18;
    let i = 0;

    typingTimerRef.current = setInterval(() => {
      i = Math.min(replyText.length, i + CHARS_PER_TICK);
      const partial = replyText.slice(0, i);

      setChats((prev) =>
        prev.map((chat) => {
          if (chat.id !== chatId) return chat;
          return {
            ...chat,
            messages: chat.messages.map((m) =>
              m.id === messageId ? { ...m, content: partial } : m
            ),
          };
        })
      );

      if (i >= replyText.length) {
        stopTypingOut();
      }
    }, TICK_MS);
  };

  // Adds, changes or removes messages of one chat.
  const updateMessages = (chatId, change) => {
    setChats((prev) =>
      prev.map((chat) =>
        chat.id === chatId
          ? { ...chat, messages: change(Array.isArray(chat.messages) ? chat.messages : []) }
          : chat
      )
    );
  };

  // Shows the user's message at once, sends it, and on failure marks that message (never a fake reply).
  const sendToChat = async (chatId, text) => {
    const messageId = `local-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    const createdAt = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

    updateMessages(chatId, (messages) => [
      ...messages,
      { id: messageId, role: 'user', content: text, createdAt },
    ]);
    setWaitingChatId(chatId);

    const markFailed = (error) => {
      updateMessages(chatId, (messages) => {
        // The chat may have been reloaded from the server meanwhile, so fall back to the last matching message.
        let index = messages.findIndex((m) => m.id === messageId);
        if (index === -1) {
          for (let i = messages.length - 1; i >= 0; i -= 1) {
            if (messages[i].role === 'user' && messages[i].content === text) { index = i; break; }
          }
        }
        if (index === -1) return messages;
        return messages.map((m, i) => (i === index ? { ...m, failed: true, error } : m));
      });
    };

    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: text, mode: modeByChat[chatId] ?? 'dev_buddy', chatId }),
      });

      if (!res.ok) {
        markFailed(await readApiError(res));
        return;
      }

      const data = await res.json();
      const reply = typeof data?.reply === 'string' ? data.reply : null;
      if (reply === null) {
        markFailed({ code: 'UPSTREAM', message: 'The backend sent no reply' });
        return;
      }
      const sources = Array.isArray(data?.sources) ? data.sources : undefined;
      const meta = data && typeof data.chat === 'object' ? data.chat : null;

      if (meta && meta.id) {
        setChats((prev) =>
          prev.map((chat) =>
            chat.id === meta.id
              ? {
                  ...chat,
                  title: typeof meta.title === 'string' && meta.title ? meta.title : chat.title,
                  updatedAt: meta.updatedAt ?? chat.updatedAt,
                }
              : chat
          )
        );
      }

      typeOutAssistantReply(chatId, reply, { sources });
    } catch (err) {
      markFailed({ code: 'NETWORK', message: 'Could not reach the backend' });
    } finally {
      setWaitingChatId((current) => (current === chatId ? null : current));
    }
  };

  const handleRetry = (message) => {
    const chatId = draftChat?.id ?? activeChatId;
    if (!chatId || !message) return;
    updateMessages(chatId, (messages) => messages.filter((m) => m.id !== message.id));
    sendToChat(chatId, message.content);
  };

  const handleSendMessage = async (content) => {
    const chatId = draftChat?.id ?? activeChatId;
    if (!chatId || !content.trim()) return;

    if (draftChat && draftChat.id === chatId) {
      const baseChat = { id: chatId, title: draftChat.title || 'New chat', messages: [] };
      setDraftChat(null);
      setActiveChatId(chatId);
      setChats((prev) => [baseChat, ...prev.filter((c) => c.id !== chatId)]);
    }

    await sendToChat(chatId, content.trim());
  };

  // No fallback to another chat (audit L19): with nothing selected the empty state is shown.
  const persistedActiveChat = chats.find((c) => c.id === activeChatId) ?? null;
  const activeChat = draftChat ?? persistedActiveChat;

  return (
    <div className="flex h-screen bg-black text-[#f3f4f6] text-[15px] leading-relaxed">
      <Sidebar
        chats={chats}
        activeChatId={activeChatId}
        onNewChat={handleNewChat}
        onSelectChat={handleSelectChat}
        onRenameChat={handleRenameChat}
        onDeleteChat={handleDeleteChat}
        isOpen={isSidebarOpen}
        onToggle={() => setIsSidebarOpen((prev) => !prev)}
      />
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <HealthBanner />
        <ChatWindow
          chat={activeChat}
          onSendMessage={handleSendMessage}
          onRetry={handleRetry}
          isWaiting={waitingChatId === activeChat?.id}
          isBusy={
            waitingChatId === activeChat?.id || typingOutChatId === activeChat?.id
          }
          mode={modeByChat[activeChat?.id] ?? 'dev_buddy'}
          onModeChange={(value) => {
            const chatId = activeChat?.id;
            if (chatId) setModeByChat((prev) => ({ ...prev, [chatId]: value }));
          }}
        />
      </div>
    </div>
  );
}

export default App;
