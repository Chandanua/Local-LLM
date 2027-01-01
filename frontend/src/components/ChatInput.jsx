import { useEffect, useRef, useState } from 'react';
import { readApiError } from '../lib/apiError.js';
import { isQuick } from '../lib/desktop.js';
import { getReady } from '../lib/ready.js';
import { useVoice } from '../lib/useVoice.js';
import { useSpeech } from '../lib/SpeechContext.jsx';
import { conversationState, decide, splitCode } from '../lib/conversation.js';
import { useVoiceApprovals } from '../lib/useVoiceApprovals.js';
import FolderPicker from './FolderPicker.jsx';
import MindDot from './MindDot.jsx';
import VoiceOverlay from './VoiceOverlay.jsx';
import { stopEverything } from './ControlPanel.jsx';

// Words shown on an attachment chip after the upload.
// P4.3: 'indexing' = a big file stored and searchable by keywords; a background job adds the rest (see Jobs).
const READY = new Set(['indexed', 'indexing', 'kept']);
const FILE_STATUS = {
  indexed: 'ready',
  indexing: 'indexing in the background',
  kept: 'ready to work on',
  empty: 'no text',
  unsupported: 'not supported',
  failed: 'failed',
};

const folderName = (dir) => String(dir).split(/[\\/]/).filter(Boolean).pop() ?? dir;

export default function ChatInput({
  onSend,
  disabled,
  isGenerating = false,
  onStop,
  onBarge,
  lastReply = '',
  autoFocus = false,
  onEnsureChat,
  layer = null,
  questions,
}) {
  const [value, setValue] = useState('');
  const [isLocked, setIsLocked] = useState(false);
  const [attachments, setAttachments] = useState([]);
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadError, setUploadError] = useState('');
  // P2.7: when on, every question is treated as a question about this chat's files.
  const [askFiles, setAskFiles] = useState(false);
  // P4.4: an indexed workspace folder searched together with this chat's files. The choice is remembered.
  const [workspaces, setWorkspaces] = useState([]);
  const [workspace, setWorkspace] = useState(() => {
    try { return window.localStorage.getItem('llm.workspace') || ''; } catch { return ''; }
  });
  const chosenWorkspace = workspaces.some((w) => w.workspace === workspace) ? workspace : '';
  const chooseWorkspace = (next) => {
    setWorkspace(next);
    try { window.localStorage.setItem('llm.workspace', next); } catch { /* private mode: not remembered */ }
  };
  const [folder, setFolder] = useState(''); // MASTER I 3.5: the folder this message is about
  const textareaRef = useRef(null);
  const fileInputRef = useRef(null);
  const voiceMetaRef = useRef(null); // what the microphone path measured for the text now in the composer
  const handsFreeRef = useRef(false); // P5.3: voice mode is on: replies are spoken and use the voice-mode prompt

  // which workspace folders are indexed (looked up again each time the menu opens, after an index finished)
  useEffect(() => {
    let live = true;
    fetch('/api/workspaces/index')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => { if (live && data) setWorkspaces(data.workspaces.filter((w) => w.indexed)); })
      .catch(() => {});
    return () => { live = false; };
  }, [isMenuOpen]);

  useEffect(() => {
    if (autoFocus && !disabled && textareaRef.current) {
      textareaRef.current.focus();
    }
  }, [autoFocus, disabled]);

  const autoResizeTextarea = () => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    const maxHeight = 160; // px, roughly 8-10 lines
    const newHeight = Math.min(el.scrollHeight, maxHeight);
    el.style.height = `${newHeight}px`;
  };

  useEffect(() => {
    if (disabled) {
      setIsLocked(false);
      setIsMenuOpen(false);
    }
  }, [disabled]);

  // Uploads the files that are not indexed yet.
  // Returns { chatId, files: [{ fileId, name }] } when every file is ready, else null.
  const uploadAttachments = async () => {
    const pending = attachments.filter((att) => !READY.has(att.status));
    const mark = (resultFor) =>
      setAttachments((prev) => prev.map((att) => ({ ...att, ...resultFor(att) })));
    const ready = (results) =>
      attachments
        .map((att) => ({ fileId: results?.get(att.id)?.fileId ?? att.fileId, name: att.name }))
        .filter((f) => f.fileId);

    setIsUploading(true);
    try {
      const chatId = await onEnsureChat();
      if (!pending.length) return { chatId, files: ready(null) };

      const formData = new FormData();
      // Uploads belong to a chat; text fields go before files for multer.
      formData.append('chatId', chatId);
      pending.forEach((att) => formData.append('files', att.file, att.name));

      const res = await fetch('/api/upload', { method: 'POST', body: formData });
      if (!res.ok) throw new Error((await readApiError(res)).message);
      const { files = [] } = await res.json();

      // Results come back in the order the files were sent.
      const results = new Map(
        pending.map((att, i) => [
          att.id,
          {
            status: files[i]?.status ?? 'failed',
            warning: files[i]?.warnings?.[0] ?? '',
            fileId: files[i]?.fileId,
          },
        ])
      );
      mark((att) => results.get(att.id));

      const bad = pending.filter((att) => !READY.has(results.get(att.id).status));
      if (!bad.length) return { chatId, files: ready(results) };
      const why = bad.map((att) => `${att.name}: ${results.get(att.id).warning || FILE_STATUS[results.get(att.id).status]}`);
      setUploadError(`Not sent. ${why.join('; ')}. Remove the file and send again.`);
      return null;
    } catch (err) {
      const reason = err?.message || 'upload failed';
      mark((att) => (READY.has(att.status) ? null : { status: 'failed', warning: reason }));
      setUploadError(`Not sent. Upload failed: ${reason}`);
      return null;
    } finally {
      setIsUploading(false);
    }
  };

  const handleSend = async (override, voiceMeta) => {
    const trimmed = (typeof override === 'string' ? override : value).trim();
    if (!trimmed || disabled || isLocked) return;
    setIsLocked(true);
    setUploadError('');

    let chatId;
    let sentFiles = [];
    if (attachments.length > 0) {
      const uploaded = await uploadAttachments();
      if (!uploaded) {
        setIsLocked(false);
        return; // the text and the files stay, so nothing is lost
      }
      chatId = uploaded.chatId;
      sentFiles = uploaded.files;
    }

    // P2.7: files travel as data next to the message, never pasted into its text.
    const voice = voiceMeta ?? voiceMetaRef.current;
    voiceMetaRef.current = null;
    onSend(trimmed, chatId, { attachments: sentFiles, askFiles, workspace: chosenWorkspace, folder, ...(voice ? { voice } : {}), ...(handsFreeRef.current ? { conversation: true } : {}) });
    setValue('');
    setAttachments([]);
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
    }
    setTimeout(() => {
      setIsLocked(false);
    }, 400);
  };

  // A folder dropped here becomes the folder of this message (the desktop app asks once what he may do in it); files are attached as always.
  const handleDrop = async (e) => {
    const items = [...(e.dataTransfer?.items ?? [])].filter((i) => i.kind === 'file');
    if (!items.length) return;
    e.preventDefault();
    const dir = items.find((i) => i.webkitGetAsEntry?.()?.isDirectory)?.getAsFile();
    if (!dir) { handleFilesSelected({ target: { files: e.dataTransfer.files, value: '' } }); return; }
    if (!window.desktop?.dropFolder) { setUploadError('A folder can be dropped only in the Jarvis app.'); return; }
    if (isQuick()) { setUploadError('Open the main window to choose a folder.'); return; }
    const out = await window.desktop.dropFolder(dir);
    if (out?.ok) { setFolder(out.folder); setUploadError(''); } else if (out?.error) setUploadError(out.error);
  };

  // P5.1: words from the microphone. Push-to-talk puts them in the composer (Enter sends); hands-free (voice mode, P5.3) acts on them.
  const speech = useSpeech(); // P5.2: read replies aloud
  const speechRef = useRef(speech);
  speechRef.current = speech;
  const busyRef = useRef(false);
  busyRef.current = Boolean(disabled || isLocked || isGenerating);
  const handleSendRef = useRef(null);
  handleSendRef.current = handleSend;
  const voiceRef = useRef(null);
  const [heard, setHeard] = useState('');
  const [notice, setNotice] = useState('');
  const approvalsRef = useRef(null);

  // Sends when the chat is free again (a barge-in or "stop" has just ended the reply that was being written).
  const sendWhenFree = (text, meta, tries = 0) => {
    if (!busyRef.current || tries >= 25) handleSendRef.current(text, meta);
    else setTimeout(() => sendWhenFree(text, meta, tries + 1), 100);
  };

  const stoppedText = (jobs) => (jobs > 1 ? 'Stopped. The jobs of this chat are ended.' : jobs ? 'Stopped. The job is ended.' : 'Stopped.');
  const onVoiceWords = (text, meta, { confidence, noSpeechProb }) => {
    const waiting = approvalsRef.current?.pending[0] ?? null;
    const d = decide(text, { confidence, noSpeechProb }, { approvalWaiting: Boolean(waiting) });
    setHeard(text);
    setNotice('');
    if (d.act === 'stop_everything') {
      setNotice('Stopping everything...');
      stopEverything().then((control) => {
        setNotice(control ? 'Everything is stopped. Control is on Tight.' : 'The voice and the answers here are stopped, but the backend did not answer.');
        if (control) speechRef.current.say('Everything is stopped.');
      });
    } else if (d.act === 'stop') {
      const ended = onStop?.();
      if (waiting?.runId) { approvalsRef.current.answer(waiting, 'deny'); approvalsRef.current.cancelRun(waiting.runId); }
      waiting?.drop?.(); // "stop" is no answer to "Use big brains?": it does not switch them off
      setNotice(waiting?.runId ? 'Stopped. I said no to the question and ended the job.' : stoppedText(ended));
      if (d.text) sendWhenFree(d.text, meta);
    } else if (d.act === 'approve' && !approvalsRef.current.isAnswer(waiting)) {
      setNotice('That came too early or too late. The question once more:');
    } else if (d.act === 'approve') {
      approvalsRef.current.answer(waiting, d.decision).then((err) => {
        setNotice(err || (d.decision === 'allow' ? 'You said yes.' : 'You said no.'));
        if (!err) speechRef.current.say(d.decision === 'allow' ? 'Working on it.' : 'Then I leave it.'); // (no word the microphone could take for his next answer)
      });
    } else if (d.act === 'unsure') {
      setNotice('I was not sure that was a yes or a no. Say it again, or click Yes or No.');
      speechRef.current.say('I did not catch that. Once more, please.');
    } else {
      sendWhenFree(d.text, meta);
    }
  };

  const voice = useVoice({
    enabled: !disabled && !isLocked && !isGenerating,
    // P5.3: when you start to speak over the assistant (conversation.js decides: ignore the echo, or stop everything).
    conversation: {
      state: () => conversationState({ handsFree: true, speaking: speechRef.current.speaking || speechRef.current.tail, busy: busyRef.current, transcribing: voiceRef.current?.state === 'transcribing' }),
      playbackStartedAt: () => speechRef.current.firstStartedAt() ?? null,
      replyStarted: () => speechRef.current.speaking || speechRef.current.tail,
      onBarge: (effects) => onBarge?.({ mark: effects.includes('markInterrupted') }),
    },
    onTranscript: (text, meta, { handsFree, confidence, noSpeechProb }) => {
      if (handsFree) { onVoiceWords(text, meta, { confidence, noSpeechProb }); return; }
      setValue((prev) => (prev.trim() ? `${prev.trim()} ${text}` : text));
      voiceMetaRef.current = meta;
      setTimeout(autoResizeTextarea, 0);
    },
  });
  voiceRef.current = voice;
  handsFreeRef.current = voice.handsFree;
  const { pressStart: voiceStart, pressEnd: voiceEnd } = voice;
  const approvals = useVoiceApprovals({ active: voice.handsFree, say: (q) => speechRef.current.say(q), questions });
  approvalsRef.current = approvals;
  const overlayState = conversationState({ handsFree: voice.handsFree, speaking: speech.speaking || speech.tail, busy: isGenerating, transcribing: voice.state === 'transcribing' });
  const code = splitCode(lastReply).code;

  // P5.4: the desktop tray's "Voice mode" turns hands-free on (it never turns it off: that is the button's job).
  const voiceApi = useRef(voice);
  voiceApi.current = voice;
  useEffect(() => {
    const on = () => { if (!voiceApi.current.handsFree) voiceApi.current.toggleHandsFree(); };
    window.addEventListener('jarvis:voice-mode', on);
    return () => window.removeEventListener('jarvis:voice-mode', on);
  }, []);

  // Hold Space, while no field has the focus, to talk.
  useEffect(() => {
    const free = (e) => { const t = e.target; return !t?.closest || !(t.closest('input, textarea, select, button, [contenteditable="true"]')); };
    const down = (e) => { if (e.code === 'Space' && !e.repeat && free(e)) { e.preventDefault(); voiceStart(); } };
    const up = (e) => { if (e.code === 'Space') voiceEnd(); };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    return () => { window.removeEventListener('keydown', down); window.removeEventListener('keyup', up); };
  }, [voiceStart, voiceEnd]);

  const handleKeyDown = (e) => {
    if (e.key === 'Escape') {
      if (value) {
        e.preventDefault();
        setValue('');
        setIsLocked(false);
      }
      return;
    }

    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const handlePlusClick = () => {
    if (disabled) return;
    setIsMenuOpen((prev) => !prev);
  };

  const handleFilesSelected = (event) => {
    const files = Array.from(event.target.files || []);
    if (!files.length) return;
    const now = Date.now();
    setAttachments((prev) => [
      ...prev,
      ...files.map((file, index) => ({
        id: `${now}-${index}-${file.name}`,
        name: file.name,
        size: file.size,
        type: file.type,
        kind: 'file',
        file,
      })),
    ]);
    event.target.value = '';
    setIsMenuOpen(false);
  };

  const handleRemoveAttachment = (id) => {
    setAttachments((prev) => prev.filter((att) => att.id !== id));
  };

  const handlePaste = (event) => {
    if (!event.clipboardData) return;

    const files = Array.from(event.clipboardData.files || []).filter((file) =>
      file.type.startsWith('image/')
    );

    if (!files.length) return;

    event.preventDefault();
    const now = Date.now();
    setAttachments((prev) => [
      ...prev,
      ...files.map((file, index) => ({
        id: `${now}-paste-${index}-${file.name || 'screenshot'}`,
        name: file.name || `pasted-screenshot-${now}.png`,
        size: file.size,
        type: file.type,
        kind: 'screenshot',
        file,
      })),
    ]);
  };

  const handleTextareaChange = (e) => {
    setValue(e.target.value);
    autoResizeTextarea();
    getReady();
  };

  const handleTakeScreenshot = async () => {
    if (disabled || !navigator.mediaDevices || !navigator.mediaDevices.getDisplayMedia) {
      setIsMenuOpen(false);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({ video: true });
      const video = document.createElement('video');
      video.srcObject = stream;
      await video.play();
      await new Promise((resolve) => {
        if (video.readyState >= 2) {
          resolve();
        } else {
          video.onloadeddata = () => resolve();
        }
      });
      const canvas = document.createElement('canvas');
      canvas.width = video.videoWidth || 1280;
      canvas.height = video.videoHeight || 720;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      }
      const blob = await new Promise((resolve) =>
        canvas.toBlob((b) => resolve(b), 'image/png')
      );
      video.pause();
      stream.getTracks().forEach((t) => t.stop());
      if (!blob) {
        setIsMenuOpen(false);
        return;
      }
      const file = new File([blob], `screenshot-${Date.now()}.png`, {
        type: 'image/png',
      });
      const now = Date.now();
      setAttachments((prev) => [
        ...prev,
        {
          id: `${now}-screenshot`,
          name: file.name,
          size: file.size,
          type: file.type,
          kind: 'screenshot',
          file,
        },
      ]);
    } catch (error) {
      if (typeof console !== 'undefined') {
        console.error('Screenshot capture failed', error);
      }
    } finally {
      setIsMenuOpen(false);
    }
  };

  return (
    <div className="flex justify-center">
      {voice.handsFree && (
        <VoiceOverlay
          state={overlayState}
          heard={heard}
          spoken={speech.spoken}
          code={isGenerating ? '' : code}
          notice={notice}
          error={voice.error || speech.error}
          pending={approvals.pending}
          onStop={() => setNotice(stoppedText(onStop?.()))}
          onLeave={() => { speech.stop(); voice.toggleHandsFree(); }}
        />
      )}
      <div className="w-full max-w-2xl flex flex-col gap-1">
        {(voice.state !== 'idle' || voice.error || speech.error) && (
          <p role="status" aria-live="polite" data-testid="voice-state" className={`px-2 text-xs ${voice.error || (speech.error && voice.state === 'idle') ? 'text-alert' : 'text-acc'}`}>
            {voice.error
              ? voice.error
              : voice.state === 'idle' ? `Spoken replies: ${speech.error}`
              : voice.state === 'listening' ? (voice.handsFree ? 'Listening... just talk' : 'Listening... let go when you are done')
                : 'Transcribing...'}
          </p>
        )}
        {attachments.length > 0 && (
          <div className="flex flex-wrap gap-2 text-xs text-ink animate-fadeIn">
            {attachments.map((att) => {
              const isBad = att.status && !READY.has(att.status);
              return (
                <button
                  key={att.id}
                  type="button"
                  onClick={() => {
                    handleRemoveAttachment(att.id);
                    setUploadError('');
                  }}
                  title={att.warning || 'Remove'}
                  className={`bg-raise flex items-center gap-1.5 rounded-3xl border px-3 py-1 hover:border-acc hover:shadow-cyan transition-all duration-300 transform hover:scale-105 ${
                    isBad ? 'border-alert/60' : 'border-line'
                  }`}
                >
                  <span className="text-xs font-bold uppercase text-acc">
                    {att.kind === 'screenshot' ? 'SC' : 'FILE'}
                  </span>
                  <span className="max-w-[140px] truncate">{att.name}</span>
                  {(att.status || isUploading) && (
                    <span className={`text-xs font-bold uppercase ${isBad ? 'text-alert' : 'text-soft'}`}>
                      {att.status ? FILE_STATUS[att.status] : 'reading…'}
                    </span>
                  )}
                  <span className="text-soft text-xs font-bold">×</span>
                </button>
              );
            })}
          </div>
        )}
        {askFiles && (
          <div className="flex text-xs">
            <button
              type="button"
              onClick={() => setAskFiles(false)}
              title="Turn off: questions go to the model normally"
              className="flex items-center gap-1.5 rounded-3xl border border-acc bg-raise px-3 py-1 text-acc hover:shadow-cyan transition-all duration-300"
            >
              <span className="font-bold uppercase text-xs">On</span>
              <span>Asking your files</span>
              <span className="text-soft text-xs font-bold">×</span>
            </button>
          </div>
        )}
        {chosenWorkspace && (
          <div className="flex text-xs">
            <button
              type="button"
              onClick={() => chooseWorkspace('')}
              title="Turn off: the project folder is not searched"
              className="flex items-center gap-1.5 rounded-3xl border border-acc bg-raise px-3 py-1 text-acc hover:shadow-cyan transition-all duration-300"
              data-testid="workspace-chip"
            >
              <span className="font-bold uppercase text-xs">On</span>
              <span>Searching project {folderName(chosenWorkspace)}</span>
              <span className="text-soft text-xs font-bold">×</span>
            </button>
          </div>
        )}
        {folder && (
          <div className="flex text-xs">
            <button type="button" onClick={() => setFolder('')} title={`${folder}. Click to take it away`} className="flex items-center gap-1.5 rounded-3xl border border-acc bg-raise px-3 py-1 text-acc" data-testid="folder-chip">
              <span>Working in {folderName(folder)}</span>
              <span aria-hidden="true" className="text-xs font-bold text-soft">×</span>
            </button>
          </div>
        )}
        {uploadError && (
          <div role="alert" className="rounded-xl border border-alert/40 bg-alert/10 px-3 py-1.5 text-xs text-alert">
            {uploadError}
          </div>
        )}

        <div onDragOver={(e) => { if (e.dataTransfer?.types?.includes('Files')) e.preventDefault(); }} onDrop={handleDrop} className="bg-raise flex w-full items-center gap-3 rounded-3xl border border-line px-3 py-2 shadow-lg focus-within:border-acc focus-within:shadow-cyan transition-all duration-300">
          <MindDot busy={isGenerating} layer={layer} />
          <div className="relative">
            <button
              type="button"
              className={`bg-raise inline-flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-full border border-line text-lg font-bold text-acc shadow-cyan transition-all duration-300 hover:scale-110 hover:shadow-cyan active:scale-95 ${isMenuOpen
                ? 'rotate-45 text-acc shadow-cyan scale-110'
                : ''
                }`}
              disabled={disabled}
              onClick={handlePlusClick}
            >
              <span className="mt-[-2px]">+</span>
            </button>
            {isMenuOpen && !disabled && (
              <div className="absolute left-0 bottom-full mb-2 z-20 w-56 rounded-3xl border border-line glass-effect-strong py-2 text-xs text-ink shadow-elevated backdrop-blur-xl animate-scaleIn">
                <div className="pointer-events-none absolute left-4 -bottom-1.5 h-3 w-3 rotate-45 border-l border-b border-line glass-effect" />
                <button
                  type="button"
                  className="hover:bg-hover flex w-full items-center gap-3 px-4 py-2.5 text-left hover:to-transparent transition-all duration-300"
                  onClick={() => {
                    if (fileInputRef.current) fileInputRef.current.click();
                  }}
                >
                  <span className="text-base">📎</span>
                  <span className="font-medium">Add media (file/image)</span>
                </button>
                <button
                  type="button"
                  className="hover:bg-hover flex w-full items-center gap-3 px-4 py-2.5 text-left hover:to-transparent transition-all duration-300"
                  onClick={handleTakeScreenshot}
                >
                  <span className="text-base">📸</span>
                  <span className="font-medium">Take screenshot</span>
                </button>
                <button
                  type="button"
                  role="menuitemcheckbox"
                  aria-checked={askFiles}
                  className="hover:bg-hover flex w-full items-center gap-3 px-4 py-2.5 text-left hover:to-transparent transition-all duration-300"
                  onClick={() => {
                    setAskFiles((prev) => !prev);
                    setIsMenuOpen(false);
                  }}
                >
                  <span className="text-base">{askFiles ? '☑' : '☐'}</span>
                  <span className="font-medium">Ask my files</span>
                </button>
                {workspaces.map((w) => (
                  <button
                    key={w.workspace}
                    type="button"
                    role="menuitemcheckbox"
                    aria-checked={chosenWorkspace === w.workspace}
                    className="hover:bg-hover flex w-full items-center gap-3 px-4 py-2.5 text-left hover:to-transparent transition-all duration-300"
                    onClick={() => {
                      chooseWorkspace(chosenWorkspace === w.workspace ? '' : w.workspace);
                      setIsMenuOpen(false);
                    }}
                    title={w.workspace}
                  >
                    <span className="text-base">{chosenWorkspace === w.workspace ? '☑' : '☐'}</span>
                    <span className="font-medium">Search project: {folderName(w.workspace)}</span>
                  </button>
                ))}
                <FolderPicker chosen={folder} onChoose={(p) => { setFolder(p); setIsMenuOpen(false); }} onError={(e) => { setUploadError(e); setIsMenuOpen(false); }} />
              </div>
            )}
            <input
              ref={fileInputRef}
              type="file"
              multiple
              className="hidden"
              onChange={handleFilesSelected}
            />
          </div>
          <textarea
            ref={textareaRef}
            className="flex-1 resize-none bg-transparent px-1 py-1 text-sm text-ink placeholder:text-soft focus:outline-none overflow-y-auto"
            rows={1}
            placeholder={isGenerating ? 'Writing the answer… you can already type' : disabled ? 'Select a chat to start messaging' : 'Ask anything'}
            value={value}
            onChange={handleTextareaChange}
            onKeyDown={handleKeyDown}
            onPaste={handlePaste}
            // while an answer is written he can go on typing (sending waits): a box that locks itself drops the keys, and "y" would press Yes on a card
            disabled={disabled && !isGenerating}
          />
          {isGenerating ? (
            <button
              type="button"
              onClick={onStop}
              aria-label="Stop generating"
              title="Stop generating"
              className="inline-flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full border border-alert/60 bg-alert/10 transition-all duration-300 hover:scale-110 hover:bg-alert/20 active:scale-90"
            >
              <span className="h-2.5 w-2.5 rounded-sm bg-alert/10" />
            </button>
          ) : (
          <>
          {value.trim() ? (
            <button
              type="button"
              onClick={() => handleSend()}
              disabled={disabled || isLocked}
              aria-label="Send message"
              title="Send (Enter)"
              className="bg-acc text-on inline-flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full text-sm font-medium shadow-cyan transition-all duration-300 hover:scale-110 active:scale-90 disabled:cursor-not-allowed disabled:opacity-50"
            >
              ➤
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => (speech.speaking ? speech.stop() : speech.setOn(!speech.on))}
            aria-pressed={speech.on}
            aria-label={speech.speaking ? 'Stop speaking' : 'Read replies aloud'}
            title={speech.speaking ? 'Stop speaking' : speech.on ? 'Replies are read aloud. Click to turn off.' : 'Read replies aloud (a voice that runs on this laptop)'}
            className={`inline-flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full border text-sm transition-all duration-300 ${speech.speaking ? 'animate-pulse border-acc bg-acc/15 text-ink' : speech.on ? 'border-acc bg-acc/15 text-ink' : 'border-line text-soft hover:text-ink'}`}
          >
            {speech.speaking ? '■' : speech.on ? '🔊' : '🔈'}
          </button>
          <button
            type="button"
            onClick={() => { speech.unlock(); setHeard(''); setNotice(''); voice.toggleHandsFree(); }}
            aria-pressed={voice.handsFree}
            aria-label="Hands-free voice"
            title={voice.handsFree ? 'Hands-free is on: it sends each sentence. Click to turn off.' : 'Hands-free: talk without holding a button (use a headset)'}
            className={`inline-flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full border text-sm transition-all duration-300 ${voice.handsFree ? 'border-acc bg-acc/15 text-ink' : 'border-line text-soft hover:text-ink'}`}
          >
            ∞
          </button>
          <button
            type="button"
            onPointerDown={(e) => { e.currentTarget.setPointerCapture?.(e.pointerId); voice.pressStart(); }}
            onPointerUp={voice.pressEnd}
            onPointerCancel={voice.pressEnd}
            onContextMenu={(e) => e.preventDefault()}
            disabled={disabled || isLocked || voice.handsFree}
            aria-label="Hold to talk"
            title="Hold to talk (or hold Space)"
            className={`bg-acc text-on inline-flex h-8 w-8 flex-shrink-0 touch-none select-none items-center justify-center rounded-full text-sm font-medium shadow-cyan transition-all duration-300 hover:shadow-cyan hover:scale-110 active:scale-90 bg-alert text-on ${voice.state === 'listening' && !voice.handsFree
 ? ' shadow-cyan animate-pulse scale-110'
 : 'disabled:opacity-50 disabled:cursor-not-allowed'
 }`}
          >
            🎤
          </button>
          </>
          )}
        </div>
      </div>
    </div>
  );
}
