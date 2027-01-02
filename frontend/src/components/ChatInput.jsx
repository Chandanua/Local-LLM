import { useCallback, useEffect, useRef, useState } from 'react';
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
import YesNo from './YesNo.jsx';
import PermChip from './PermChip.jsx';
import { stopEverything } from '../lib/control.js';
import { Icon } from '../look/icons.jsx';
import { useLook } from '../look/look.js';
import { Item, MenuButton } from '../look/parts.jsx';
import { sfx } from '../look/sound.js';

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
  wantFolder = '',
  onFolderTaken,
  onControl,
}) {
  const look = useLook();
  const [value, setValue] = useState('');
  const [isLocked, setIsLocked] = useState(false);
  const [attachments, setAttachments] = useState([]);
  const [over, setOver] = useState(false); // a file is held over the box
  const held = useRef(null); // the talk button is held down: push to talk instead of hands-free
  const [isUploading, setIsUploading] = useState(false);
  const [uploadError, setUploadError] = useState('');
  const [snip, setSnip] = useState(''); // what to do next after "Take a screenshot"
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
  const loadWorkspaces = useCallback(() => {
    fetch('/api/workspaces/index').then((r) => (r.ok ? r.json() : null)).then((data) => { if (data) setWorkspaces(data.workspaces.filter((w) => w.indexed)); }).catch(() => {});
  }, []);
  useEffect(loadWorkspaces, [loadWorkspaces]);

  // A folder picked elsewhere (sidebar, Projects, the search box) lands here.
  useEffect(() => { if (!wantFolder) return; setFolder(wantFolder); onFolderTaken?.(); textareaRef.current?.focus(); }, [wantFolder, onFolderTaken]);

  useEffect(() => {
    if (autoFocus && !disabled && textareaRef.current) {
      textareaRef.current.focus();
    }
  }, [autoFocus, disabled]);

  const autoResizeTextarea = () => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    const maxHeight = 220; // px, roughly 9 lines
    const newHeight = Math.min(el.scrollHeight, maxHeight);
    el.style.height = `${newHeight}px`;
  };

  useEffect(() => {
    if (disabled) {
      setIsLocked(false);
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
    sfx('send');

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
  // "Did you say WhatsApp Beta?": a name of his that was heard only nearly right. { id, heard, text, question, meta, free }
  const [maybe, setMaybe] = useState(null);
  const maybeNo = useRef(0);

  // Sends when the chat is free again (a barge-in or "stop" has just ended the reply that was being written).
  const sendWhenFree = (text, meta, tries = 0) => {
    if (!busyRef.current || tries >= 25) handleSendRef.current(text, meta);
    else setTimeout(() => sendWhenFree(text, meta, tries + 1), 100);
  };

  const stoppedText = (jobs) => (jobs > 1 ? 'Stopped. The jobs of this chat are ended.' : jobs ? 'Stopped. The job is ended.' : 'Stopped.');
  const askMaybe = (heardText, sure, meta, free) => { maybeNo.current += 1; setMaybe({ id: `maybe-${maybeNo.current}`, heard: heardText, text: sure.text, question: `Did you say ${sure.name}?`, meta, free }); };
  const onVoiceWords = (text, meta, { confidence, noSpeechProb, maybe: sure }) => {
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
        if (!err && !waiting.quiet) speechRef.current.say(d.decision === 'allow' ? 'Working on it.' : 'Then I leave it.'); // (no word the microphone could take for his next answer)
      });
    } else if (d.act === 'unsure') {
      setNotice('I was not sure that was a yes or a no. Say it again, or click Yes or No.');
      speechRef.current.say('I did not catch that. Once more, please.');
    } else {
      setMaybe(null); // (new words instead of a yes or a no)
      if (sure) { askMaybe(text, sure, meta, true); return; }
      if (busyRef.current) onBarge?.({ mark: true }); // "Jarvis" left him at work until the words were understood
      sendWhenFree(d.text, meta);
    }
  };
  const maybeAsk = maybe?.free ? {
    approvalId: maybe.id, question: maybe.question, quiet: true, drop: () => setMaybe(null),
    answer: async (yes) => {
      setMaybe(null);
      if (yes) sendWhenFree(maybe.text, maybe.meta);
      else { setNotice('Then say it once more.'); speechRef.current.say('Then say it once more, please.'); }
      return '';
    },
  } : null;

  const voice = useVoice({
    enabled: !disabled && !isLocked && !isGenerating,
    // P5.3: when you start to speak over the assistant (conversation.js decides: ignore the echo, or stop everything).
    conversation: {
      state: () => conversationState({ handsFree: true, speaking: speechRef.current.speaking || speechRef.current.tail, busy: busyRef.current, transcribing: voiceRef.current?.state === 'transcribing' }),
      playbackStartedAt: () => speechRef.current.firstStartedAt() ?? null,
      replyStarted: () => speechRef.current.speaking || speechRef.current.tail,
      onBarge: (effects) => onBarge?.({ mark: effects.includes('markInterrupted') }),
      asked: () => (approvalsRef.current?.pending.length ?? 0) > 0,
      onNamed: () => { speechRef.current.unlock(); setHeard(''); setNotice(''); window.dispatchEvent(new Event('jarvis:named')); },
    },
    onTranscript: (text, meta, { handsFree, confidence, noSpeechProb, maybe: sure }) => {
      if (handsFree) { handsFreeRef.current = true; onVoiceWords(text, meta, { confidence, noSpeechProb, maybe: sure }); return; } // (the first words after "Jarvis" come before the page was drawn again)
      if (sure) askMaybe(text, sure, meta, false); else setMaybe(null);
      setValue((prev) => (prev.trim() ? `${prev.trim()} ${text}` : text));
      voiceMetaRef.current = meta;
      setTimeout(autoResizeTextarea, 0);
    },
  });
  voiceRef.current = voice;
  handsFreeRef.current = voice.handsFree;
  const { pressStart: voiceStart, pressEnd: voiceEnd } = voice;
  const approvals = useVoiceApprovals({ active: voice.handsFree, say: (q) => speechRef.current.say(q), questions: maybeAsk ? [...questions, maybeAsk] : questions });
  approvalsRef.current = approvals;
  const overlayState = conversationState({ handsFree: voice.handsFree, speaking: speech.speaking || speech.tail, busy: isGenerating, transcribing: voice.state === 'transcribing' });
  const code = splitCode(lastReply).code;

  // the talk ended before he said yes or no: his words wait in the field
  useEffect(() => {
    if (voice.handsFree || !maybe?.free) return;
    setValue((prev) => (prev.trim() ? prev : maybe.heard));
    setMaybe(null);
  }, [voice.handsFree, maybe]);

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

    event.preventDefault(); setSnip('');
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
    if (disabled) return;
    const byHand = 'Press Win+Shift+S, mark what I should see, then press Ctrl+V here.'; setUploadError('');
    if (window.desktop) { // in the app no page gets a picture of the screen by asking: Windows' own tool opens, he marks a piece and pastes it
      const out = await window.desktop.snip?.().catch(() => null); setSnip(out?.ok ? 'Mark what I should see, then press Ctrl+V here.' : byHand); return;
    }
    if (!navigator.mediaDevices?.getDisplayMedia) { setSnip(byHand); return; }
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
      if (!blob) return;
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
      if (error?.name !== 'NotAllowedError') setSnip(`The screen could not be captured. ${byHand}`); // (he closed the window himself: no word)
    }
  };

  const letGo = () => { const h = held.current; if (!h) return; clearTimeout(h.wait); if (h.at) voice.pressEnd(); };


  const isBad = (att) => att.status && !READY.has(att.status);
  const voiceWords = voice.error || (speech.error ? `Spoken replies: ${speech.error}` : voice.state === 'listening' ? (voice.handsFree ? 'Listening… just talk' : 'Listening… let go when you are done') : voice.state === 'transcribing' ? 'Writing down your words…' : '');
  const words = value.trim() !== '';

  return (
    <>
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
      {voiceWords && !voice.handsFree && <p role="status" aria-live="polite" data-testid="voice-state" className={`said ${voice.error || speech.error ? 'bad-word' : ''}`}>{voiceWords}</p>}
      {maybe && !maybe.free && value.includes(maybe.heard) && <YesNo key={maybe.id} text={maybe.question} onAnswer={(yes) => { if (yes) setValue((prev) => prev.replace(maybe.heard, () => maybe.text)); setMaybe(null); return ''; }} />}
      {uploadError && <p role="alert" className="said bad-word">{uploadError}</p>}
      {snip && !uploadError && <p role="status" className="said">{snip}</p>}
      <form
        className={`ask ${isGenerating ? 'busy' : ''} ${over ? 'over' : ''}`}
        data-ed="ask"
        data-ledge=""
        onSubmit={(e) => { e.preventDefault(); handleSend(); }}
        onDragOver={(e) => { if ([...(e.dataTransfer?.types ?? [])].includes('Files')) { e.preventDefault(); setOver(true); } }}
        onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setOver(false); }}
        onDrop={(e) => { setOver(false); handleDrop(e); }}
      >
        {(attachments.length > 0 || askFiles || chosenWorkspace) && (
          <div className="files">
            {attachments.map((att) => (
              <span key={att.id} className={isBad(att) ? 'bad-word' : ''} title={att.warning || att.name}>
                <Icon name={att.kind === 'screenshot' ? 'screen' : 'file'} size={15} />
                <span>{att.name}{att.status ? ` · ${FILE_STATUS[att.status] ?? att.status}` : isUploading ? ' · reading…' : ''}</span>
                <button type="button" className="ic" aria-label={`Remove ${att.name}`} title="Remove" onClick={() => { handleRemoveAttachment(att.id); setUploadError(''); }}><Icon name="x" /></button>
              </span>
            ))}
            {askFiles && <span data-testid="ask-files-chip"><Icon name="search" size={15} /><span>Asking your files</span><button type="button" className="ic" aria-label="Stop asking your files" title="Stop asking your files" onClick={() => setAskFiles(false)}><Icon name="x" /></button></span>}
            {chosenWorkspace && <span data-testid="workspace-chip"><Icon name="folder" size={15} /><span>Searching project {chosenWorkspace}</span><button type="button" className="ic" aria-label={`Stop searching project ${chosenWorkspace}`} title="Stop searching this project" onClick={() => chooseWorkspace('')}><Icon name="x" /></button></span>}
          </div>
        )}
        <input ref={fileInputRef} type="file" multiple hidden onChange={handleFilesSelected} />
        <textarea
          ref={textareaRef}
          rows={1}
          value={value}
          aria-label={`Message to ${look.ai}`}
          placeholder={isGenerating ? 'Writing the answer… you can already type' : look.ed.ask?.text || `Ask, or tell ${look.ai} to do something`}
          onChange={handleTextareaChange}
          onKeyDown={handleKeyDown}
          onPaste={handlePaste}
          disabled={disabled && !isGenerating}
        />
        <div className="row">
          <MenuButton icon="plus" label="Add files" disabled={disabled}>
            {(close) => <PlusRows close={close} onFiles={() => fileInputRef.current.click()} onScreen={handleTakeScreenshot} askFiles={askFiles} onAskFiles={() => setAskFiles(!askFiles)} workspaces={workspaces} chosen={chosenWorkspace} onWorkspace={chooseWorkspace} reload={loadWorkspaces} />}
          </MenuButton>
          <FolderPicker chosen={folder} onChoose={setFolder} onError={setUploadError} />
          <MindDot busy={isGenerating} layer={layer} />
          <PermChip onOpen={onControl} />
          <span className="sp" />
          <button type="button" className={`ic ${speech.on || speech.speaking ? 'on' : ''}`} aria-pressed={speech.on} aria-label={speech.speaking ? 'Stop speaking' : 'Read replies aloud'} title={speech.speaking ? 'Stop speaking' : speech.on ? 'Replies are read aloud' : 'Read replies aloud'} onClick={() => (speech.speaking ? speech.stop() : speech.setOn(!speech.on))}><Icon name="loud" /></button>
          <button
            type="button"
            className={`ic ${voice.handsFree || voice.state === 'listening' ? 'on' : ''}`}
            aria-pressed={voice.handsFree}
            aria-label={`Talk to ${look.ai}`}
            title={`Talk to ${look.ai}. Or hold it (or the Space key) and speak: the words land in the box`}
            onContextMenu={(e) => e.preventDefault()}
            onPointerDown={(e) => { if (e.button || disabled || isLocked || voice.handsFree) return; e.currentTarget.setPointerCapture(e.pointerId); held.current = { at: 0, wait: setTimeout(() => { held.current.at = Date.now(); voice.pressStart(); }, 280) }; }}
            onPointerUp={letGo}
            onPointerCancel={letGo}
            onClick={() => { if (held.current?.at) { held.current = null; return; } held.current = null; speech.unlock(); setHeard(''); setNotice(''); voice.toggleHandsFree(); }}
          ><Icon name="mic" /></button>
          {isGenerating
            ? <button type="button" className="send" aria-label="Stop generating" title="Stop" onClick={onStop}><Icon name="halt" /></button>
            : <button type="submit" className="send" aria-label="Send message" title="Send (Enter)" disabled={disabled || isLocked || !words}><Icon name="send" /></button>}
        </div>
      </form>
    </>
  );
}

// What the plus button offers.
function PlusRows({ close, onFiles, onScreen, askFiles, onAskFiles, workspaces, chosen, onWorkspace, reload }) {
  useEffect(() => { reload(); }, [reload]);
  const then = (work) => () => { close(); work(); };
  return <>
    <Item icon="file" onClick={then(onFiles)}>Add files</Item>
    <Item icon="screen" onClick={then(onScreen)}>Take a screenshot</Item>
    <Item icon="search" role="menuitemcheckbox" aria-checked={askFiles} sel={askFiles} onClick={then(onAskFiles)}>Ask my files</Item>
    {workspaces.map((w) => <Item key={w.workspace} icon="folder" role="menuitemcheckbox" aria-checked={w.workspace === chosen} sel={w.workspace === chosen} title={w.workspace} onClick={then(() => onWorkspace(w.workspace === chosen ? '' : w.workspace))}>Search project {w.workspace}</Item>)}
  </>;
}
