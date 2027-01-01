// One message. His own stands in a bubble on the right, the answer as plain text beside the small ribbon. What can be done with it (copy, change, ask again, undo,
// details) lies in one quiet row under it: seen when the pointer is there, always seen on the newest answer.
import { useEffect, useRef, useState } from 'react';
import { describeErrorCode } from '../lib/apiError.js';
import { answeredBy } from '../lib/brainView.js';
import { formatTimestamp } from '../lib/time.js';
import Core from '../look/Core.jsx';
import { Icon } from '../look/icons.jsx';
import MessageMarkdown from './MessageMarkdown.jsx';
import FileChips from './FileChips.jsx';
import RunDetails from './RunDetails.jsx';
import SentDetails from './SentDetails.jsx';
import UndoButton from './UndoButton.jsx';

const PREVIEW_MAX = 200;

function CopyButton({ text }) {
  const [copied, setCopied] = useState(false);
  const timer = useRef(null);
  useEffect(() => () => clearTimeout(timer.current), []);
  const copy = async () => {
    try { await navigator.clipboard.writeText(text); } catch (err) { console.error('Failed to copy:', err); return; }
    setCopied(true);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopied(false), 2000);
  };
  const label = copied ? 'Copied' : 'Copy message';
  return <button type="button" className="ic" onClick={copy} title={label} aria-label={label}><Icon name={copied ? 'check' : 'copy'} /></button>;
}

// His own words, open for a change. Enter sends, Shift+Enter makes a new line, Esc leaves it as it was.
function Change({ text, onSend, onLeave }) {
  const [words, setWords] = useState(text);
  const box = useRef(null);
  useEffect(() => { const el = box.current; el.focus(); el.setSelectionRange(el.value.length, el.value.length); }, []);
  const send = () => { if (words.trim()) onSend(words.trim()); };
  const onKey = (e) => {
    if (e.key === 'Escape') { e.stopPropagation(); onLeave(); }
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(); }
  };
  return (
    <div className="change">
      <textarea ref={box} className="txt wide" aria-label="Change your message" rows={Math.min(10, words.split('\n').length + Math.floor(words.length / 70))} value={words} onChange={(e) => setWords(e.target.value)} onKeyDown={onKey} />
      <div className="row"><button type="button" className="btn" onClick={onLeave}>Cancel</button><button type="button" className="btn go" disabled={!words.trim()} onClick={send}>Send</button></div>
    </div>
  );
}

// What stood here before he changed his words or asked again. Nothing is lost.
function Before({ list }) {
  return (
    <details className="tuck" data-testid="before">
      <summary>{list.length === 1 ? 'Earlier version' : `Earlier versions (${list.length})`}</summary>
      {list.map((b, i) => <div key={i} className="was"><p>{b.q}</p>{b.a ? <MessageMarkdown content={b.a} /> : <p>No answer.</p>}</div>)}
    </details>
  );
}

function Own({ message, isNew, onRetry, onEdit }) {
  const [changing, setChanging] = useState(false);
  // failed: set by this browser session; meta.failed: saved by the backend (survives a reload).
  const failed = Boolean(message.failed || message.meta?.failed);
  const files = Array.isArray(message.meta?.attachments) ? message.meta.attachments : [];
  const before = Array.isArray(message.meta?.before) ? message.meta.before : [];
  if (changing && onEdit) return <div className="u wide"><Change text={message.content} onLeave={() => setChanging(false)} onSend={(words) => { setChanging(false); onEdit(message, words); }} /></div>;
  return (
    <div className={`u${isNew ? ' new' : ''}`} data-role="user">
      <div className="says">{message.content}</div>
      {files.length > 0 && <div className="files">{files.map((f) => <span key={f.fileId} title={f.name}><Icon name="file" size={14} /><span>{f.name}</span></span>)}</div>}
      {failed && (
        <div role="alert" className="row end"><span className="bad-word">Not answered: {message.error?.message || describeErrorCode(message.meta?.errorCode)}</span>
          {onRetry && <button type="button" className="btn" onClick={() => onRetry(message)}><Icon name="again" />Retry</button>}
        </div>
      )}
      <div className="acts">
        <time>{formatTimestamp(message.createdAt)}</time>
        <CopyButton text={message.content} />
        {onEdit && <button type="button" className="ic" title="Change this message" aria-label="Change this message" onClick={() => setChanging(true)}><Icon name="pen" /></button>}
      </div>
      {before.length > 0 && <Before list={before} />}
    </div>
  );
}

function Source({ source }) {
  const text = typeof source?.preview === 'string' ? source.preview.trim() : '';
  return ( // P2.8: "auth-flow.pdf p.3", "store.js L10-L42"; older answers only have the file name.
    <details className="tuck">
      <summary>{source?.label || source?.file || 'Unknown file'}{source?.kind && <small>{source.kind}</small>}</summary>
      <p className="quote">{text ? (text.length > PREVIEW_MAX ? `${text.slice(0, PREVIEW_MAX)}…` : text) : 'No preview available.'}</p>
    </details>
  );
}

function Answer({ message, newest, onContinue, onAgain }) {
  const meta = message.meta ?? {};
  // Live replies carry sources on the message; replies loaded from disk carry them in meta (P2.7).
  const given = message.sources ?? meta.sources;
  const sources = Array.isArray(given) ? given : [];
  const flags = meta.flags ?? {};
  const used = Array.isArray(meta.memoryUsed) ? meta.memoryUsed : []; // P4.2 (book 8.6.6): what memory went into this answer is always visible.
  // 1B.12: the dry line stands apart from the answer
  const joke = meta.joke && message.content.endsWith(meta.joke) ? meta.joke : '';
  const answer = joke ? message.content.slice(0, -joke.length).trimEnd() : message.content;
  const runId = meta.job?.runId;
  const sentRef = meta.sentRef ?? (meta.brain?.layer > 1 ? runId : null); // (an answer made at home sent nothing)
  return (
    <div className="b" data-role="assistant">
      <Core size={30} live={false} />
      <div>
        <MessageMarkdown content={answer} />
        {joke && <p className="joke">{joke}</p>}
        {(flags.stopped || flags.cutOff || flags.truncated) && (
          <div className="row">
            {flags.stopped && <span className="hint">Stopped</span>}
            {flags.cutOff && <span className="hint">Cut off at the length limit</span>}
            {flags.truncated && <span role="status" className="hint warned">Chat too long: older parts may be missing</span>}
            {flags.cutOff && onContinue && <button type="button" className="btn" onClick={onContinue}>Continue</button>}
          </div>
        )}
        {sources.length > 0 && <div className="tucks" data-testid="sources"><b>Sources</b>{sources.map((s, i) => <Source key={i} source={s} />)}</div>}
        {used.length > 0 && (
          <details className="tuck" data-testid="memory-used">
            <summary>From memory ({used.length})</summary>
            <ul>{used.map((u) => <li key={u.id}>{u.kind === 'episode' ? 'earlier: ' : ''}{u.text}</li>)}</ul>
          </details>
        )}
        {runId && meta.job.undo && <FileChips runId={runId} />}
        {message.content && (
          <div className={`acts${newest || meta.job?.undo ? ' stay' : ''}`}>
            <CopyButton text={answer} />
            {onAgain && <button type="button" className="ic" title="Try again" aria-label="Try again" onClick={onAgain}><Icon name="again" /></button>}
            {meta.job?.undo && <UndoButton runId={runId} />}
            {runId && <RunDetails runId={runId} />}
            {sentRef && <SentDetails refId={sentRef} />}
            <span className="by">{[meta.brain?.name && answeredBy(meta.brain), formatTimestamp(message.createdAt)].filter(Boolean).join(' · ')}</span>
          </div>
        )}
      </div>
    </div>
  );
}

export default function MessageBubble({ message, newest = false, isNew = false, onRetry, onContinue, onEdit, onAgain }) {
  return message.role === 'user'
    ? <Own message={message} isNew={isNew} onRetry={onRetry} onEdit={onEdit} />
    : <Answer message={message} newest={newest} onContinue={onContinue} onAgain={onAgain} />;
}
