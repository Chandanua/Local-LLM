import { useEffect, useRef, useState } from 'react';
import Sidebar from './components/Sidebar.jsx';
import ChatWindow from './components/ChatWindow.jsx';
import HealthBanner from './components/HealthBanner.jsx';
import { readApiError } from './lib/apiError.js';

// A chat keeps one stable key in this browser session, even when a new chat gets its server id.
const keyOf = (chat) => chat?.localKey ?? chat?.id;

const randomKey = () => `draft-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

// A new chat exists only in the browser until its first send (or first upload); the server issues its id.
const newDraft = () => {
  const id = randomKey();
  return { id, localKey: id, title: 'New chat', messages: [], isDraft: true };
};

function App() {
  const [chats, setChats] = useState([]);
  const [activeChatId, setActiveChatId] = useState(null);
  const [draftChat, setDraftChat] = useState(null);
  const [waitingKey, setWaitingKey] = useState(null);
  const [typingKey, setTypingKey] = useState(null);
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  // Persona is remembered per chat (audit H7); unknown chats use dev_buddy.
  const [modeByChat, setModeByChat] = useState({});
  const typingTimerRef = useRef(null);
  // draft key -> promise of the server id, so one draft is created only once
  const creatingRef = useRef(new Map());

  const resetServerMemory = async () => {
    try {
      await fetch('/api/chat/reset', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
    } catch (err) {
      // not important: nothing to reset without a chat id
    }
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
        console.error('Failed to load chats', err);
      }

      if (cancelled) return;
      await resetServerMemory();
      setActiveChatId(null);
      setDraftChat(newDraft());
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
    setTypingKey(null);
  };

  const handleNewChat = async () => {
    setWaitingKey(null);
    stopTypingOut();
    await resetServerMemory();
    setActiveChatId(null);
    setDraftChat(newDraft());
  };

  const handleRenameChat = async (chat) => {
    if (!chat || !chat.id || chat.isDraft) return;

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
      if (!res.ok) throw new Error((await readApiError(res)).message);

      const updated = await res.json();
      if (!updated || !updated.id) return;

      setChats((prev) =>
        prev.map((c) =>
          c.id === updated.id
            ? { ...c, title: updated.title || c.title, updatedAt: updated.updatedAt ?? c.updatedAt }
            : c
        )
      );
    } catch (err) {
      console.error('Failed to rename chat', err);
    }
  };

  const handleDeleteChat = async (chat) => {
    if (!chat || !chat.id) return;

    const confirmed = window.confirm('Delete this chat from history?');
    if (!confirmed) return;

    try {
      // A draft has nothing on the server yet.
      if (!chat.isDraft) {
        const res = await fetch(`/api/chats/${encodeURIComponent(chat.id)}`, {
          method: 'DELETE',
        });
        if (!res.ok && res.status !== 404) {
          throw new Error((await readApiError(res)).message);
        }
      }

      const remaining = chats.filter((c) => c.id !== chat.id);
      setChats((prev) => prev.filter((c) => c.id !== chat.id));
      if (activeChatId === chat.id) {
        setActiveChatId(remaining[0]?.id ?? null);
      }
      setWaitingKey((current) => (current === keyOf(chat) ? null : current));
      setTypingKey((current) => (current === keyOf(chat) ? null : current));
    } catch (err) {
      console.error('Failed to delete chat', err);
    }
  };

  const handleSelectChat = async (id) => {
    setDraftChat(null);
    setActiveChatId(id);
    setWaitingKey(null);
    stopTypingOut();

    if (chats.find((c) => c.id === id)?.isDraft) return;

    try {
      const res = await fetch(`/api/chats/${encodeURIComponent(id)}`);
      if (!res.ok) throw new Error((await readApiError(res)).message);

      const chat = await res.json();
      if (!chat || !chat.id) return;

      setChats((prev) => {
        const localKey = prev.find((c) => c.id === chat.id)?.localKey;
        const merged = localKey ? { ...chat, localKey } : chat;
        return [merged, ...prev.filter((c) => c.id !== chat.id)];
      });
    } catch (err) {
      console.error('Failed to load chat', err);
    }
  };

  // Changes the messages of one chat.
  const updateMessages = (key, change) => {
    setChats((prev) =>
      prev.map((chat) =>
        keyOf(chat) === key
          ? { ...chat, messages: change(Array.isArray(chat.messages) ? chat.messages : []) }
          : chat
      )
    );
  };

  // Returns the server id of a chat, creating it first if it is still a draft.
  const ensureServerChat = (chat) => {
    if (!chat.isDraft) return Promise.resolve(chat.id);

    const key = keyOf(chat);
    const pending = creatingRef.current.get(key);
    if (pending) return pending;

    // First use: the draft moves into the list, then the server creates it.
    setDraftChat((draft) => (keyOf(draft) === key ? null : draft));
    setChats((prev) => (prev.some((c) => keyOf(c) === key) ? prev : [chat, ...prev]));
    setActiveChatId((current) => current ?? chat.id);

    const creating = (async () => {
      let res;
      try {
        res = await fetch('/api/chats', { method: 'POST' });
      } catch (err) {
        throw Object.assign(new Error('Could not reach the backend'), { code: 'NETWORK' });
      }
      if (!res.ok) {
        const failure = await readApiError(res);
        throw Object.assign(new Error(failure.message), { code: failure.code });
      }
      const created = await res.json();
      setChats((prev) =>
        prev.map((c) => (keyOf(c) === key ? { ...c, id: created.id, isDraft: false } : c))
      );
      setActiveChatId((current) => (current === chat.id ? created.id : current));
      return created.id;
    })();

    creating.catch(() => creatingRef.current.delete(key)); // so Retry can create it
    creatingRef.current.set(key, creating);
    return creating;
  };

  const typeOutAssistantReply = (key, replyText, extra = {}) => {
    stopTypingOut();

    const messageId = `reply-${Date.now().toString(36)}`;
    const createdAt = new Date().toISOString();
    updateMessages(key, (messages) => [
      ...messages,
      { id: messageId, role: 'assistant', content: '', createdAt, ...extra },
    ]);
    setTypingKey(key);

    const CHARS_PER_TICK = 2;
    const TICK_MS = 18;
    let i = 0;

    typingTimerRef.current = setInterval(() => {
      i = Math.min(replyText.length, i + CHARS_PER_TICK);
      const partial = replyText.slice(0, i);
      updateMessages(key, (messages) =>
        messages.map((m) => (m.id === messageId ? { ...m, content: partial } : m))
      );
      if (i >= replyText.length) stopTypingOut();
    }, TICK_MS);
  };

  // Shows the user's message at once, sends it, and on failure marks that message (never a fake reply).
  const sendMessage = async (chat, text, knownChatId) => {
    const key = keyOf(chat);
    const creating = knownChatId ? Promise.resolve(knownChatId) : ensureServerChat(chat);
    const messageId = randomKey();

    updateMessages(key, (messages) => [
      ...messages,
      { id: messageId, role: 'user', content: text, createdAt: new Date().toISOString() },
    ]);
    setWaitingKey(key);

    const markFailed = (error) => {
      updateMessages(key, (messages) => {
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
      const chatId = await creating;
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: text, mode: modeByChat[key] ?? 'dev_buddy', chatId }),
      });

      if (!res.ok) {
        markFailed(await readApiError(res));
        return;
      }

      const data = await res.json();
      if (typeof data?.reply !== 'string') {
        markFailed({ code: 'UPSTREAM', message: 'The backend sent no reply' });
        return;
      }
      const meta = typeof data.chat === 'object' ? data.chat : null;
      if (meta?.id) {
        setChats((prev) =>
          prev.map((c) =>
            c.id === meta.id
              ? { ...c, title: meta.title || c.title, updatedAt: meta.updatedAt ?? c.updatedAt }
              : c
          )
        );
      }

      typeOutAssistantReply(key, data.reply, {
        sources: Array.isArray(data.sources) ? data.sources : undefined,
      });
    } catch (err) {
      markFailed(err?.code ? { code: err.code, message: err.message } : { code: 'NETWORK', message: 'Could not reach the backend' });
    } finally {
      setWaitingKey((current) => (current === key ? null : current));
    }
  };

  // No fallback to another chat (audit L19): with nothing selected the empty state is shown.
  const persistedActiveChat = chats.find((c) => c.id === activeChatId) ?? null;
  const activeChat = draftChat ?? persistedActiveChat;
  const activeKey = keyOf(activeChat);

  const handleSendMessage = async (content, knownChatId) => {
    if (!activeChat || !content.trim()) return;
    await sendMessage(activeChat, content.trim(), knownChatId);
  };

  const handleRetry = (message) => {
    if (!activeChat || !message) return;
    updateMessages(activeKey, (messages) => messages.filter((m) => m.id !== message.id));
    sendMessage(activeChat, message.content);
  };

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
          onEnsureChat={() => ensureServerChat(activeChat)}
          onRetry={handleRetry}
          isWaiting={Boolean(activeKey) && waitingKey === activeKey}
          isBusy={Boolean(activeKey) && (waitingKey === activeKey || typingKey === activeKey)}
          mode={modeByChat[activeKey] ?? 'dev_buddy'}
          onModeChange={(value) => {
            if (activeKey) setModeByChat((prev) => ({ ...prev, [activeKey]: value }));
          }}
        />
      </div>
    </div>
  );
}

export default App;
