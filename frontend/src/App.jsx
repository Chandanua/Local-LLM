import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Sidebar from './components/Sidebar.jsx';
import Palette from './components/Palette.jsx';
import ChatWindow from './components/ChatWindow.jsx';
import HealthBanner from './components/HealthBanner.jsx';
import BrainCard, { BRAIN_QUESTION } from './components/BrainCard.jsx';
import MoneyCard from './components/MoneyCard.jsx';
import SettingsDialog, { TABS } from './components/SettingsDialog.jsx';
import EditLayer from './components/EditLayer.jsx';
import Control from './pages/Control.jsx';
import Lectures, { RecordingSign } from './pages/Lectures.jsx';
import Library from './pages/Library.jsx';
import Projects from './pages/Projects.jsx';
import Routines from './pages/Routines.jsx';
import Skills from './pages/Skills.jsx';
import { stopEverything } from './lib/control.js';
import { Icon } from './look/icons.jsx';
import { kitMoment, useKit } from './kit/state.js';
import { changeSkin, loadLook, takeLook, useLook } from './look/look.js';
import { NAV, SKINS } from './look/options.js';
import { EdSheet, Toast, keyName, pressed, toast } from './look/parts.jsx';
import { sfx } from './look/sound.js';
import { startSparks } from './look/sparks.js';
import { changeEar, mutedNow, startEar, useEar } from './lib/ear.js';
import { startDictate } from './lib/dictate.js';
import { loadFolders, loadProfile, nameOf, useHis } from './lib/his.js';
import { useTrail } from './lib/useTrail.js';
import { useSpeech } from './lib/SpeechContext.jsx';
import { listFacts } from './lib/memory.js';
import { readApiError } from './lib/apiError.js';
import { call } from './lib/store.js';
import { showMade, useMade } from './lib/made.js';
import Pane from './components/Pane.jsx';
import { getReady } from './lib/ready.js';
import { followRun } from './lib/runs.js';
import { streamChat } from './lib/streamChat.js';
import { desktopBridge, isQuick, parseHash } from './lib/desktop.js';
import { useBriefingVoice } from './lib/useBriefing.js';
import { createStreamStore } from './lib/streamStore.js';
import { answerMoney, brainProblem, loadBrain, saveBrain } from './lib/brain.js';
import { lineFor, loadCharacter } from './lib/character.js';

// A chat keeps one stable key in this browser session, even when a new chat gets its server id.
const keyOf = (chat) => chat?.localKey ?? chat?.id;

const randomKey = () => `draft-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

// A new chat exists only in the browser until its first send (or first upload); the server issues its id.
const newDraft = () => {
  const id = randomKey();
  return { id, localKey: id, title: 'New chat', messages: [], isDraft: true };
};

function App() {
  const speech = useSpeech(); // P5.2: spoken replies
  const quick = isQuick(); // P5.4: the small quick-ask window of the desktop app
  useBriefingVoice(speech, !quick); // P5.5: tells the backend you are at the desk; reads a briefing aloud when speech is on
  const [chats, setChats] = useState([]);
  const [activeChatId, setActiveChatId] = useState(null);
  const [draftChat, setDraftChat] = useState(null);
  // Chats whose answer is being written; each has its own AbortController for the Stop button.
  const [busyKeys, setBusyKeys] = useState([]);
  const [stream] = useState(createStreamStore);
  // MASTER I 3.1: jobs that run beside the chat: { key: their line in the stream store, chat: the chat's key, runId, startedAt }. The chat itself stays free.
  const [liveJobs, setLiveJobs] = useState([]);
  const liveRef = useRef(new Set()); // run ids that are shown already
  const addJob = (job) => { liveRef.current.add(job.runId); setLiveJobs((prev) => [...prev.filter((j) => j.runId !== job.runId), job]); };
  const dropJob = (job) => {
    liveRef.current.delete(job.runId); stream.clear(job.key); setLiveJobs((prev) => prev.filter((j) => j.runId !== job.runId));
    setAskBrain((prev) => prev.filter((q) => q.job !== job.runId)); setAskMoney((prev) => prev.filter((q) => q.job !== job.runId));
  };
  const controllersRef = useRef(new Map());
  const interruptedRef = useRef(new Set()); // P5.3: chats whose running reply was talked over: the saved reply gets interrupted: true
  // the window: the page he is on, the settings (a tab, or ''), the search box, and the sidebar
  const look = useLook(); const his = useHis(); const hearing = useEar();
  const { shown: shownFile } = useMade();
  const [page, setPage] = useState('chat');
  const [settings, setSettings] = useState('');
  const [finding, setFinding] = useState(false);
  const [editing, setEditing] = useState(false);
  const startEdit = () => { setSettings(''); setSlim(false); setPage('chat'); setEditing(true); };
  const [slim, setSlim] = useState(() => { try { return localStorage.getItem('jarvis.slim') === '1' || window.innerWidth <= 820; } catch { return false; } });
  const fold = () => setSlim((v) => { try { localStorage.setItem('jarvis.slim', v ? '0' : '1'); } catch { /* only forgotten at the next start */ } return !v; });
  const [wantFolder, setWantFolder] = useState(null); // a pinned folder he clicked: the message box takes it
  const folderTaken = useCallback(() => setWantFolder(null), []);
  const [gone, setGone] = useState([]); // chats he just deleted: out of sight at once, really deleted when the Undo button has gone
  // I1B: the question about big brains: { n, key, again } after an answer (again: a Yes asks the big one the same question), { n: id, key, id } from a job that waits
  const [askBrain, setAskBrain] = useState([]);
  const askAfter = (key, again) => setAskBrain((prev) => [...prev.filter((q) => q.id), { n: `after-${Date.now()}`, key, again }]);
  const [askMoney, setAskMoney] = useState([]); // 1B.9: open questions about an amount: { key, id, text }
  const [layerByChat, setLayerByChat] = useState({}); // 1B.11: which layer thinks right now, per chat that is being answered
  // P4.2: pending facts per chat, for the "Remember this?" chips. The extraction job runs once a chat has been quiet
  // for a while, so the open chat is asked again every minute and when the window gets focus.
  const [pendingByChat, setPendingByChat] = useState({});
  const refreshPending = async (chatId) => {
    // a new chat has a local draft id until the server makes it: nothing to ask for yet
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(chatId ?? '')) return;
    try {
      const facts = await listFacts({ status: 'pending', chatId });
      setPendingByChat((prev) => ({ ...prev, [chatId]: facts }));
    } catch {
      // not important: the chips simply do not show
    }
  };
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
      if (!navigatedRef.current) { // (a notification click or tray command that arrived while the chats were loading wins over the empty start)
        await resetServerMemory();
        setActiveChatId(null);
        setDraftChat(newDraft());
      }
      commandRef.current?.();
    };

    loadChatsAndStartNew();

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!activeChatId || page !== 'chat') return undefined;
    refreshPending(activeChatId);
    const again = () => refreshPending(activeChatId);
    const timer = setInterval(again, 60000);
    window.addEventListener('focus', again);
    return () => {
      clearInterval(timer);
      window.removeEventListener('focus', again);
    };
  }, [activeChatId, page]);

  // P5.4: the desktop shell asks for a page by setting a short hash (#chat=<id>, #view=jobs, #voice=1); it is read, applied, then cleared
  // so the same click twice still counts. Always the latest closure, because it uses the current state setters and handlers.
  const [shownRun, setShownRun] = useState(''); // a planned job that asks something: its steps, opened from the sign on the desktop
  const openView = (view, run = '') => {
    if (view === 'memory' || view === 'settings') setSettings(view === 'memory' ? 'memory' : 'brain');
    else { setShownRun(run); setPage(view === 'jobs' ? 'routines' : view); }
  };
  const commandRef = useRef(null);
  const navigatedRef = useRef(false);
  commandRef.current = () => {
    if (!desktopBridge()) return; // only the desktop shell gives commands; a link with a hash in a plain browser does nothing
    const cmd = parseHash(window.location.hash);
    if (!Object.keys(cmd).length) return;
    window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}`);
    navigatedRef.current = true;
    if (cmd.chat) { handleSelectChat(cmd.chat); refreshPending(cmd.chat); } else if (cmd.view) openView(cmd.view, cmd.run);
    if (cmd.voice) { setPage('chat'); window.dispatchEvent(new Event('jarvis:voice-mode')); }
  };
  useEffect(() => {
    const onHash = () => commandRef.current?.();
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);
  // Quick-ask: each time the window opens it starts a fresh chat (unless a reply is still being written, or a job of this chat runs: it may have a question) and puts the
  // cursor in the box.
  const quickOpenRef = useRef(null);
  quickOpenRef.current = () => {
    if (!busyKeys.length && !jobsHere().length) handleNewChat();
    setTimeout(() => [...document.querySelectorAll('textarea')].find((t) => t.offsetParent !== null && !t.disabled)?.focus(), 60); // the composer (other text boxes may be hidden)
  };
  useEffect(() => {
    if (!quick) return undefined;
    const onOpen = () => quickOpenRef.current?.();
    window.addEventListener('jarvis:quick-open', onOpen);
    return () => window.removeEventListener('jarvis:quick-open', onOpen);
  }, [quick]);

  const handleNewChat = async () => {
    setPage('chat');
    setActiveChatId(null);
    setDraftChat(newDraft());
    await resetServerMemory();
  };

  const change = (id, patch) => setChats((prev) => prev.map((c) => (c.id === id ? { ...c, ...patch } : c)));
  // The name or the pin of a chat: shown at once, put back when the backend says no.
  const handleChangeChat = async (chat, patch) => {
    if (!chat?.id || chat.isDraft) return;
    const was = Object.fromEntries(Object.keys(patch).map((k) => [k, chat[k]]));
    change(chat.id, patch);
    try { await call(`/api/chats/${encodeURIComponent(chat.id)}`, 'PATCH', patch); } catch (err) { change(chat.id, was); toast(`Not saved: ${err.message}`); }
  };

  const handleDeleteChat = (chat) => {
    if (!chat?.id) return;
    const open = activeChatId === chat.id || draftChat?.id === chat.id;
    setGone((prev) => [...prev, chat.id]);
    if (open) handleNewChat();
    toast('The chat is deleted.', {
      undo: () => { setGone((prev) => prev.filter((id) => id !== chat.id)); if (open) handleSelectChat(chat.id); },
      after: async () => {
        controllersRef.current.get(keyOf(chat))?.abort();
        try { if (!chat.isDraft) await call(`/api/chats/${encodeURIComponent(chat.id)}`, 'DELETE', undefined, { keepalive: true }); setChats((prev) => prev.filter((c) => c.id !== chat.id)); } catch (err) { setGone((prev) => prev.filter((id) => id !== chat.id)); toast(`The chat could not be deleted: ${err.message}`); }
      },
    });
  };

  const handleSelectChat = async (id) => {
    setPage('chat');
    setDraftChat(null);
    setActiveChatId(id);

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
      for (const job of chat.jobs ?? []) if (!liveRef.current.has(job.runId)) followJob(chat.id, job);
    } catch (err) {
      console.error('Failed to load chat', err);
    }
  };

  // A job that was running before this page was opened (or was started in another window): its line comes back, and its answer when it is done.
  const followJob = async (chatId, { runId, startedAt }) => {
    const job = { key: `run-${runId}`, chat: chatId, runId, startedAt: Date.parse(startedAt) };
    stream.start(job.key); addJob(job);
    await followRun(runId, {
      phases: true,
      onEvent: (name, data) => {
        if (name === 'phase') stream.setPhase(job.key, { text: data.text, at: Date.now() });
        else if (name === 'approval_request') stream.setApproval(job.key, data);
        else if (name === 'approval_resolved') stream.setApproval(job.key, null);
        else if (name === 'ask_brain') setAskBrain((prev) => [...prev.filter((q) => q.id !== data.id), { n: data.id, key: job.key, id: data.id, job: runId }]);
        else if (name === 'ask_brain_done') setAskBrain((prev) => prev.filter((q) => q.id !== data.id));
        else if (name === 'ask_money') setAskMoney((prev) => [...prev.filter((q) => q.id !== data.id), { key: job.key, id: data.id, text: data.text, job: runId }]);
        else if (name === 'ask_money_done') setAskMoney((prev) => prev.filter((q) => q.id !== data.id));
      },
    });
    for (let i = 0; i < 20; i += 1) { // the answer is written a moment after the job has ended
      const chat = await fetch(`/api/chats/${encodeURIComponent(chatId)}`).then((r) => (r.ok ? r.json() : null)).catch(() => null);
      if (chat && !chat.jobs?.some((j) => j.runId === runId)) {
        setChats((prev) => prev.map((c) => (c.id === chatId ? { ...c, ...chat, localKey: c.localKey } : c)));
        break;
      }
      await new Promise((resolve) => { setTimeout(resolve, 500); });
    }
    dropJob(job);
  };
  const jobsHere = () => liveJobs.filter((j) => j.chat === activeKey || j.chat === activeChatId);
  const handleStopJob = (job) => { fetch(`/api/runs/${encodeURIComponent(job.runId)}/cancel`, { method: 'POST' }).catch(() => {}); };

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

  const setBusy = (key, busy) => {
    setBusyKeys((keys) => {
      const others = keys.filter((k) => k !== key);
      return busy ? [...others, key] : others;
    });
  };

  // The window is hidden (in the tray, or quick-ask that lost the focus) but still listens, so the backend sends no sign by itself: this does.
  useKit(busyKeys.length ? 'work' : null);
  const tellHim = (chatId) => { if (document.hidden) desktopBridge()?.notify({ title: 'Jarvis has a question', body: 'Open the chat to answer Yes or No.', chatId }); };

  // Shows the user's message at once, streams the answer, and on failure marks that message (never a fake reply).
  // extras (P2.7): { attachments: [{ fileId, name }], askFiles, workspace } — files go as data, never inside the text.
  const sendMessage = async (chat, text, knownChatId, extras = {}) => {
    const key = keyOf(chat);
    const creating = knownChatId ? Promise.resolve(knownChatId) : ensureServerChat(chat);
    const messageId = randomKey();
    const controller = new AbortController();
    controllersRef.current.set(key, controller);
    stream.start(key);
    const attachments = Array.isArray(extras.attachments) ? extras.attachments.filter((a) => a?.fileId) : [];
    const askFiles = extras.askFiles === true;
    const workspace = typeof extras.workspace === 'string' ? extras.workspace : '';
    const folder = typeof extras.folder === 'string' ? extras.folder : '';
    const voice = extras.voice && Number.isFinite(extras.voice.audioMs) && Number.isFinite(extras.voice.sttMs) ? { audioMs: extras.voice.audioMs, sttMs: extras.voice.sttMs } : null;

    // instead: 'last' = his newest message with other words, or the same once more. The old pair goes out of sight now, and for good when the server says so.
    const instead = extras.instead === 'last';
    updateMessages(key, (messages) => [
      ...messages.map((m, i) => (instead && i >= messages.findLastIndex((x) => x.role === 'user') ? { ...m, leaving: true } : m)),
      {
        id: messageId,
        role: 'user',
        content: text,
        fresh: true,
        createdAt: new Date().toISOString(),
        ...(attachments.length ? { meta: { attachments } } : {}),
      },
    ]);
    setBusy(key, true);

    const settleOld = (replaced) => updateMessages(key, (messages) => {
      const old = messages.filter((m) => m.leaving);
      if (!old.length) return messages;
      if (!replaced) return messages.map((m) => (m.leaving ? { ...m, leaving: undefined } : m));
      const before = [...(old[0].meta?.before ?? []), { q: old[0].content, a: old.slice(1).map((m) => m.content).join('\n\n') }].slice(-5);
      return messages.filter((m) => !m.leaving).map((m) => (m.id === messageId ? { ...m, meta: { ...m.meta, before } } : m));
    });

    const markFailed = (error) => {
      if (error?.code !== 'STOPPED') kitMoment('bad');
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

    // The finished (or stopped) answer goes into the chat once.
    const addReply = ({ id = randomKey(), content, meta, sources }) => {
      const reply = { id, role: 'assistant', content, createdAt: new Date().toISOString(), meta, sources };
      updateMessages(key, (messages) =>
        messages.some((m) => m.id === id)
          ? messages.map((m) => (m.id === id ? { ...reply, createdAt: m.createdAt } : m))
          : [...messages, reply]
      );
    };

    let meta = null;
    let done = null;
    let line = key; // where this answer is being written in the stream store
    let job = null;
    let failure = null;
    const talking = speech.on || extras.conversation === true; // P5.3: in a voice conversation the reply is always spoken
    try {
      const chatId = await creating;
      speech.begin(); // a new reply cuts off the last one's sound and starts numbering again
      const result = await streamChat({
        url: '/api/chat',
        body: {
          message: text,
          chatId,
          ...(attachments.length ? { attachments: attachments.map((a) => a.fileId) } : {}),
          ...(askFiles ? { askFiles: true } : {}),
          ...(workspace ? { workspace } : {}),
          ...(folder ? { folder } : {}),
          ...(instead ? { instead: 'last' } : {}),
          ...(voice ? { voice } : {}),
          ...(talking ? { speak: true, voiceMode: true, ...(speech.voice ? { ttsVoice: speech.voice } : {}) } : {}),
        },
        signal: controller.signal,
        detachOnDone: talking, // the text is final at `done`; the audio keeps arriving without holding the chat
        onEvent: (name, data) => {
          if (name === 'job') { // it became a job: it gets a line of its own, and the chat is free again
            job = { key: `run-${data.runId}`, chat: key, runId: data.runId, startedAt: Date.now(), title: text };
            line = job.key;
            stream.start(line); addJob(job);
            if (controllersRef.current.get(key) === controller) { controllersRef.current.delete(key); setBusy(key, false); stream.clear(key); }
          } else if (name === 'token') {
            stream.append(line, data.t);
          } else if (name === 'replace') {
            stream.replace(line, data.text); // I1: a sentence claimed something that did not happen; the server corrected it
          } else if (name === 'phase') {
            stream.setPhase(line, { text: data.text, at: Date.now() });
          } else if (name === 'meta') {
            meta = data;
            settleOld(data.replaced === true);
            if (data.askBrain === true) askAfter(key, false);
            if (data.chat?.id) {
              setChats((prev) =>
                prev.map((c) =>
                  c.id === data.chat.id
                    ? { ...c, title: data.chat.title || c.title, updatedAt: data.chat.updatedAt ?? c.updatedAt }
                    : c
                )
              );
            }
          } else if (name === 'approval') {
            tellHim(chatId);
            stream.setApproval(line, data); // P5.6: the card ("Should I look at your screen?") shows in place of the answer until you click
          } else if (name === 'approval_done') {
            stream.setApproval(line, null);
          } else if (name === 'audio' || name === 'speech_error' || name === 'speech_done') {
            if (job && name === 'audio' && !job.spoke) { job.spoke = true; speech.begin(); } // its voice starts numbering again
            speech.handle(name, data);
          } else if (name === 'ask_brain') {
            tellHim(chatId);
            setAskBrain((prev) => [...prev, { n: data.id, key, id: data.id, job: job?.runId }]); // a job waits for his Yes or No
          } else if (name === 'ask_brain_done') {
            setAskBrain((prev) => prev.filter((q) => q.id !== data.id));
          } else if (name === 'ask_money') {
            tellHim(chatId);
            setAskMoney((prev) => [...prev, { key, id: data.id, text: data.text, job: job?.runId }]);
          } else if (name === 'ask_money_done') {
            setAskMoney((prev) => prev.filter((q) => q.id !== data.id));
          } else if (name === 'brain') {
            if (!job) setLayerByChat((prev) => ({ ...prev, [key]: data.layer }));
          } else if (name === 'done') {
            done = data;
            if (data.askBrain === true) askAfter(key, !data.brainMode); // the laptop did not know it, or he asked for the big one
            if (data.brainMode) loadBrain(); // "go offline" typed or spoken: the dot and the settings follow
            if (data.level) loadCharacter();
            if (data.look) takeLook(data.look); // “make the text bigger”: the page follows at once
            if (data.page) { if (data.page.mute === true) changeEar({ muted: true }); else if (data.page.mute === false) mutedNow(); if (typeof data.page.speak === 'boolean') speech.setOn(data.page.speak); } // “mute the mic”, “read your answers aloud”
          } else if (name === 'error') {
            failure = data;
          }
        },
      });

      if (!result.ok) {
        markFailed(await readApiError(result.response));
        return;
      }
      if (failure) {
        markFailed(failure);
        return;
      }

      const content = stream.text(line);
      const sources = meta?.sources?.length ? meta.sources : undefined;
      if (result.aborted) {
        if (content) addReply({ content, sources, meta: { flags: { stopped: true, ...(interruptedRef.current.delete(key) ? { interrupted: true } : {}) } } });
        else markFailed({ code: 'STOPPED', message: 'Stopped before an answer' });
      } else if (done) {
        const flags = done.flags && Object.keys(done.flags).length ? done.flags : undefined;
        const memoryUsed = meta?.memoryUsed?.length ? meta.memoryUsed : undefined;
        addReply({ id: done.messageId ?? undefined, content, sources, meta: { usage: done.usage ?? undefined, flags, memoryUsed, joke: done.joke, brain: done.brain, sentRef: done.sentRef, ...(done.runId ? { job: { runId: done.runId, ...(done.undo ? { undo: true } : {}) } } : {}) } });
        if (!talking) sfx('done');
        kitMoment('happy');
        // P5.4: when the window is hidden (tray) a finished answer is announced by the desktop app.
        // (no part of the answer goes into the notification: it would show on the lock screen and in screen sharing; the person opens the chat)
        if (document.hidden && desktopBridge()) lineFor('answer_ready', chatId).then((line) => desktopBridge().notify({ title: 'Answer ready', body: `Open Jarvis to read it.${line ? ` ${line}` : ''}`, chatId }));
      } else {
        markFailed({ code: 'UPSTREAM', message: 'The answer broke off before it was finished' });
      }
    } catch (err) {
      markFailed(err?.code ? { code: err.code, message: err.message } : { code: 'NETWORK', message: 'Could not reach the backend' });
    } finally {
      settleOld(false); // nothing came back: the old words stand again
      if (talking && done) speech.attach(controller); // so Stop can still end the sound
      if (job) dropJob(job);
      if (controllersRef.current.get(key) === controller) {
        controllersRef.current.delete(key);
        setBusy(key, false);
        stream.clear(key);
        setLayerByChat(({ [key]: _, ...rest }) => rest);
        setAskMoney((prev) => prev.filter((q) => q.job || q.key !== key));
        setAskBrain((prev) => prev.filter((q) => q.job || !(q.id && q.key === key))); // the job is over, nobody waits for it
      }
    }
  };

  // No fallback to another chat (audit L19): with nothing selected the empty state is shown.
  const persistedActiveChat = chats.find((c) => c.id === activeChatId) ?? null;
  const activeChat = draftChat ?? persistedActiveChat;
  const activeKey = keyOf(activeChat);
  useEffect(() => { showMade(null); }, [page, activeChatId]); // the panel belongs to what he looks at

  const handleSendMessage = async (content, knownChatId, extras) => {
    if (!activeChat || !content.trim()) return;
    await sendMessage(activeChat, content.trim(), knownChatId, extras);
  };

  // his answer on the card; after a Yes the question that was too hard goes to the big one
  const handleBrainAnswer = async ({ n, key, again, id }, yes, { spoken = false } = {}) => {
    if (!(await saveBrain({ cloud: yes, ...(id ? { ask: id } : {}) }))) return brainProblem();
    setAskBrain((prev) => prev.filter((q) => q.n !== n));
    if (yes && again && key === activeKey && !controllersRef.current.has(key)) handleSendMessage('Ask the big one for this.', undefined, spoken ? { conversation: true } : undefined);
    return '';
  };
  // the same questions for the voice mode: said aloud, answered by voice
  const brainAnswerRef = useRef(null);
  brainAnswerRef.current = handleBrainAnswer;
  const questions = useMemo(() => [
    ...askBrain.map((q) => ({ approvalId: `brain-${q.n}`, question: BRAIN_QUESTION, answer: (yes, how) => brainAnswerRef.current(q, yes, how), drop: () => setAskBrain((prev) => prev.filter((x) => x.n !== q.n)) })),
    ...askMoney.map((q) => ({ approvalId: q.id, question: q.text, answer: (yes) => answerMoney(q.id, yes) })),
  ], [askBrain, askMoney]);

  // the window opens or comes back to the front: the model gets loaded (typing and the microphone do the same)
  useEffect(() => {
    const seen = () => { if (!document.hidden) getReady(); };
    seen();
    window.addEventListener('focus', seen);
    window.addEventListener('jarvis:quick-open', seen);
    return () => { window.removeEventListener('focus', seen); window.removeEventListener('jarvis:quick-open', seen); };
  }, []);

  // "Stop everything" from the page, the tray or the hotkey: the voice and every answer end here too
  useEffect(() => {
    const stopAll = () => { speech.stop(); for (const c of controllersRef.current.values()) c.abort(); };
    window.addEventListener('jarvis:stop-everything', stopAll);
    return () => window.removeEventListener('jarvis:stop-everything', stopAll);
  }, [speech]);
  // Stop (the button, the voice screen, "stop" said aloud): the answer that is being written; if there is none, the jobs of this chat. -> how many jobs were ended
  const handleStop = () => {
    speech.stop();
    const writing = controllersRef.current.get(activeKey);
    if (writing) { writing.abort(); return 0; }
    const jobs = jobsHere();
    jobs.forEach(handleStopJob);
    return jobs.length;
  };

  // P5.3: you talked over the assistant. Same stop as the button; the reply is marked interrupted (in the chat, and on the server when it was stored already).
  const handleBarge = ({ mark = true } = {}) => {
    const key = activeKey;
    const writing = controllersRef.current.has(key);
    if (writing) interruptedRef.current.add(key); // the stopped reply is saved with interrupted: true when it arrives
    speech.stop();
    controllersRef.current.get(key)?.abort();
    if (writing || !mark) return;
    const last = [...(Array.isArray(activeChat?.messages) ? activeChat.messages : [])].reverse().find((m) => m.role === 'assistant' && m.id && !m.meta?.failed);
    if (!last || !persistedActiveChat) return;
    updateMessages(key, (messages) => messages.map((m) => (m.id === last.id ? { ...m, meta: { ...m.meta, flags: { ...m.meta?.flags, interrupted: true } } } : m)));
    fetch(`/api/chats/${encodeURIComponent(persistedActiveChat.id)}/messages/${encodeURIComponent(last.id)}/interrupted`, { method: 'POST' }).catch(() => {});
  };

  const handleRetry = (message) => {
    if (!activeChat || !message) return;
    updateMessages(activeKey, (messages) => messages.filter((m) => m.id !== message.id));
    // A retry sends the same files again (they are saved on the message), so the same gate applies.
    sendMessage(activeChat, message.content, undefined, { attachments: message.meta?.attachments });
  };

  // His newest message with other words, or ("Try again") the same once more. One that never reached an answer simply goes out again.
  const handleEdit = (message, words) => {
    if (!activeChat || !message) return;
    if (message.failed) { handleRetry({ ...message, content: words }); return; }
    sendMessage(activeChat, words, undefined, { attachments: message.meta?.attachments, instead: 'last' });
  };

  // --- the window ---
  const shownChats = chats.filter((c) => !gone.includes(c.id));
  const trail = useTrail(page, activeKey, (place) => place.page !== 'chat' || shownChats.some((c) => keyOf(c) === place.chat), (place) => {
    if (place.page !== 'chat') setPage(place.page); else handleSelectChat(chats.find((c) => keyOf(c) === place.chat).id);
  });
  const talk = () => { setPage('chat'); window.dispatchEvent(new Event('jarvis:voice-mode')); };
  const stopAll = async () => { const done = await stopEverything(); toast(done ? 'Everything is stopped.' : 'The backend did not answer. Quit Jarvis in the tray to be sure.'); };
  const workIn = (folder) => { if (activeChat?.messages?.length) handleNewChat(); else setPage('chat'); setWantFolder(folder.path); };
  const pinned = his.folders.filter((f) => f.pinned && f.there);

  useEffect(() => { loadLook(); loadProfile(); loadFolders(); startEar(); startDictate(); return startSparks(); }, []);
  useEffect(() => { // he said "Jarvis": the answer is written in the chat
    const on = () => setPage('chat');
    window.addEventListener('jarvis:named', on);
    return () => window.removeEventListener('jarvis:named', on);
  }, []);
  useEffect(() => { document.title = page === 'chat' ? activeChat?.title || look.ai : NAV[page]; }, [page, activeChat?.title, look.ai]);
  const keysRef = useRef(null);
  keysRef.current = (e) => {
    const k = look.keys;
    const does = pressed(e, k.stop) ? stopAll : quick ? null : pressed(e, k.new) ? handleNewChat : pressed(e, k.search) ? () => setFinding((v) => !v) : pressed(e, k.side) ? fold : pressed(e, k.settings) ? () => setSettings((v) => (v ? '' : 'brain')) : null;
    if (does) { e.preventDefault(); does(); }
  };
  useEffect(() => { const on = (e) => keysRef.current(e); window.addEventListener('keydown', on); return () => window.removeEventListener('keydown', on); }, []);

  const rows = () => [
    ...Object.entries(NAV).filter(([id]) => id !== 'search').map(([id, name]) => ({ id: `go-${id}`, name: id === 'new' ? 'New chat' : name, kind: 'Page', icon: id === 'new' ? 'plus' : 'side', run: () => (id === 'new' ? handleNewChat() : setPage(id)) })),
    { id: 'do-talk', name: `Talk to ${look.ai}`, kind: 'Action', icon: 'mic', more: 'voice hands free speak', run: talk },
    { id: 'do-stop', name: 'Stop everything', kind: 'Action', icon: 'halt', run: stopAll },
    { id: 'do-edit', name: 'Edit on the page', kind: 'Action', icon: 'pen', more: 'customise change look words colours', run: () => startEdit() },
    ...pinned.map((f) => ({ id: `in-${f.path}`, name: f.name, kind: 'Folder', icon: 'folder', more: f.path, run: () => workIn(f) })),
    ...Object.entries(TABS).map(([id, t]) => ({ id: `set-${id}`, name: t.name, kind: 'Settings', icon: 'sliders', more: t.more, run: () => setSettings(id) })),
    ...Object.entries(SKINS).map(([id, name]) => ({ id: `skin-${id}`, name, kind: 'Theme', icon: 'drop', more: 'colour dark light', run: () => changeSkin({ skin: id }) })),
    ...shownChats.map((c, i) => ({ id: `chat-${keyOf(c)}`, name: c.title || 'New chat', kind: 'Chat', icon: 'chat', quiet: i > 7, run: () => handleSelectChat(c.id) })),
  ];
  const cards = (askBrain.length > 0 || askMoney.length > 0) && <>
    {askBrain.map((q) => <BrainCard key={q.n} onAnswer={(yes) => handleBrainAnswer(q, yes)} />)}
    {askMoney.map((q) => <MoneyCard key={q.id} question={q} />)}
  </>;

  return (
    <div className={`app ${quick ? 'quick' : slim ? 'slim' : ''} ${desktopBridge() && !quick ? 'desktop' : ''} ${shownFile ? 'paned' : ''}`} id="app">
      {!quick && <Sidebar chats={shownChats} activeId={activeChatId} page={page} folders={pinned} history={trail} name={nameOf(his.profile)}
        heyWords={hearing.muted ? 'Microphone muted' : hearing.wake && !hearing.problem ? 'Say “Jarvis”' : `Talk to ${look.ai}`} heyOn={!hearing.muted} onHey={talk} onNew={handleNewChat} onSearch={() => setFinding(true)} onPage={(id) => { setShownRun(''); setPage(id); }}
        onSelect={handleSelectChat} onRename={(chat, title) => handleChangeChat(chat, { title })} onPin={(chat, on) => handleChangeChat(chat, { pinned: on })} onDelete={handleDeleteChat}
        onFolder={workIn} onSettings={(tab) => setSettings(tab ?? 'appearance')} onFold={fold} />}
      <div className="main">
        {!quick && <header className="bar">
          {slim && <button type="button" className="ic" aria-label="Show the sidebar" title={`Show the sidebar (${keyName('side')})`} onClick={fold}><Icon name="side" /></button>}
          <span className="title" data-testid="title">{page === 'chat' ? activeChat?.title || 'New chat' : NAV[page]}</span><span className="sp" />{page !== 'lectures' && <RecordingSign onOpen={() => setPage('lectures')} />}
        </header>}
        {!quick && <HealthBanner />}
        {page !== 'chat' && cards && <div className="over">{cards}</div>}
        {page === 'projects' && <Projects onWorkIn={workIn} />}
        {page === 'library' && <Library onOpenChat={handleSelectChat} />}
        {page === 'lectures' && <Lectures />}
        {page === 'routines' && <Routines run={shownRun} onRun={setShownRun} />}
        {page === 'skills' && <Skills />}
        {page === 'control' && <Control />}
        {/* The chat stays alive behind the other pages, so typed words and running work survive a look around. */}
        <div className="chatpage" hidden={page !== 'chat'}>
          <ChatWindow
            cards={cards}
            wantFolder={wantFolder}
            onFolderTaken={folderTaken}
            onControl={quick ? undefined : () => setPage('control')}
            quick={quick}
            questions={questions}
            liveJobs={jobsHere()}
            onStopJob={handleStopJob}
            chat={activeChat}
            onSendMessage={handleSendMessage}
            onEnsureChat={() => ensureServerChat(activeChat)}
            onRetry={handleRetry}
            onEdit={handleEdit}
            onContinue={() => handleSendMessage('Continue exactly where you stopped.')}
            isBusy={Boolean(activeKey) && busyKeys.includes(activeKey)}
            stream={stream}
            onStop={handleStop}
            onBarge={handleBarge}
            layer={layerByChat[activeKey] ?? null}
            pendingFacts={activeChatId ? pendingByChat[activeChatId] : undefined}
            onMemoryChanged={() => activeChatId && refreshPending(activeChatId)}
          />
        </div>
      </div>
      {shownFile && <Pane key={shownFile.path} file={shownFile} />}
      {settings && <SettingsDialog tab={settings} onTab={setSettings} onClose={() => setSettings('')} onEdit={startEdit} onOpenChat={(id) => { setSettings(''); handleSelectChat(id); refreshPending(id); }} />}
      {finding && <Palette rows={rows()} onClose={() => setFinding(false)} />}
      {editing && <EditLayer onDone={() => setEditing(false)} />}
      <EdSheet /><Toast />
    </div>
  );
}

export default App;
