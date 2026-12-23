import SentDetails from './SentDetails.jsx';
import RunDetails from './RunDetails.jsx';
import UndoButton from './UndoButton.jsx';
import { answeredBy } from '../lib/brainView.js';
import { useState } from 'react';
import MessageMarkdown from './MessageMarkdown.jsx';
import { describeErrorCode } from '../lib/apiError.js';
import { formatTimestamp } from '../lib/time.js';

const CHIP = 'rounded-full border px-2 py-0.5 text-[10px] uppercase tracking-wide';

export default function MessageBubble({
  message,
  isFirstInGroup = true,
  showTimestamp = true,
  onRetry,
  onContinue,
}) {
  const isUser = message.role === 'user';
  // failed: set by this browser session; meta.failed: saved by the backend (survives a reload).
  const failed = isUser && Boolean(message.failed || message.meta?.failed);
  const errorText = failed ? message.error?.message || describeErrorCode(message.meta?.errorCode) : '';
  const timestamp = formatTimestamp(message.createdAt);
  // Live replies carry sources on the message; replies loaded from disk carry them in meta (P2.7).
  const rawSources = message.sources ?? message.meta?.sources;
  const sources = Array.isArray(rawSources) ? rawSources : null;
  const hasSources = !isUser && sources && sources.length > 0;
  const attachments = isUser && Array.isArray(message.meta?.attachments) ? message.meta.attachments : [];

  const flags = (!isUser && message.meta?.flags) || {};
  // P4.2 (book 8.6.6): what memory went into this answer is always visible.
  const memoryUsed = !isUser && Array.isArray(message.meta?.memoryUsed) ? message.meta.memoryUsed : [];

  // 1B.12: his dry line stands apart from the answer
  const joke = !isUser && message.meta?.joke && message.content.endsWith(message.meta.joke) ? message.meta.joke : '';
  const answer = joke ? message.content.slice(0, -joke.length).trimEnd() : message.content;

  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(answer);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000); // Reset after 2 seconds
    } catch (err) {
      console.error('Failed to copy:', err);
    }
  };

  return (
    <div className={`flex w-full flex-col gap-1 ${isUser ? 'items-end' : 'items-start'}`}>
      <div
        className={`flex w-full gap-3 ${isUser ? 'flex-row-reverse' : 'flex-row'
          }`}
      >
        {isFirstInGroup ? (
          <div
            className={`flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-full text-[11px] font-bold shadow-md ${isUser
              ? 'bg-gradient-to-br from-[#374151] to-[#1f2937] text-[#e5e7eb] border border-[#4b5563]'
              : 'bg-gradient-to-br from-[#22d3ee]/30 to-[#a78bfa]/30 text-[#f9fafb] border border-[#22d3ee]/50 shadow-cyan'
              }`}
          >
            {isUser ? 'U' : 'AI'}
          </div>
        ) : (
          <div className="h-9 w-9 flex-shrink-0" />
        )}
        <div
          className={`rounded-2xl px-4 py-2.5 text-[15px] leading-relaxed break-words shadow-md transition-all duration-300 hover:shadow-lg animate-fadeIn ${isUser
            ? 'w-fit max-w-[65%] whitespace-pre-wrap bg-gradient-to-br from-[#1a1f27] to-[#0f1419] text-[#f9fafb] border border-[#374151] hover:border-[#4b5563]'
            : 'min-w-0 flex-1 bg-gradient-to-br from-[#0a0e14] to-[#0f1419] text-[#e5e7eb] border border-[#374151] hover:border-[#22d3ee]/50'
            }`}
        >
          {isUser ? message.content : <MessageMarkdown content={answer} />}
          {joke && <p className="mt-1.5 text-sm italic text-[#9ca3af]">{joke}</p>}
        </div>
      </div>
      {attachments.length > 0 && (
        <div className="flex max-w-[65%] flex-wrap justify-end gap-1.5 pr-12">
          {attachments.map((att) => (
            <span
              key={att.fileId}
              title={att.name}
              className={`${CHIP} flex items-center gap-1 normal-case border-[#374151] text-[#9ca3af]`}
            >
              <span className="font-bold uppercase text-[#22d3ee]">File</span>
              <span className="max-w-[140px] truncate">{att.name}</span>
            </span>
          ))}
        </div>
      )}
      {!isUser && message.content && (
        <div className="flex flex-wrap pl-12">
          <button
            type="button"
            onClick={handleCopy}
            className="rounded-md px-1.5 py-0.5 text-[11px] text-[#6b7280] transition-colors hover:text-[#22d3ee]"
            title="Copy message"
          >
            {copied ? 'Copied' : 'Copy message'}
          </button>
          {message.meta?.brain?.name && (
            <span className="px-1.5 py-0.5 text-[11px] text-[#6b7280]">{answeredBy(message.meta.brain)}</span>
          )}
          {message.meta?.job?.undo && <UndoButton runId={message.meta.job.runId} />}
          {message.meta?.job?.runId && <RunDetails runId={message.meta.job.runId} />}
          {(message.meta?.sentRef || message.meta?.job?.runId) && <SentDetails refId={message.meta.sentRef ?? message.meta.job.runId} />}
        </div>
      )}
      {failed && (
        <div role="alert" className="flex w-full justify-end pr-12 animate-fadeIn">
          <div className="flex max-w-[65%] items-center gap-3 rounded-xl border border-[#7f1d1d] bg-[#1f0a0a] px-3 py-1.5 text-xs text-[#fecaca]">
            <span>Not answered: {errorText}</span>
            {onRetry && (
              <button
                type="button"
                onClick={() => onRetry(message)}
                className="rounded-full border border-[#f87171] px-2.5 py-0.5 font-medium text-[#fecaca] transition-all duration-300 hover:bg-[#7f1d1d]"
              >
                Retry
              </button>
            )}
          </div>
        </div>
      )}
      {(flags.stopped || flags.cutOff || flags.truncated) && (
        <div className="flex flex-wrap items-center gap-2 pl-11">
          {flags.stopped && <span className={`${CHIP} border-[#374151] text-[#9ca3af]`}>Stopped</span>}
          {flags.cutOff && <span className={`${CHIP} border-[#374151] text-[#9ca3af]`}>Cut off at the length limit</span>}
          {flags.truncated && (
            <span role="status" className={`${CHIP} border-[#b45309] text-[#fcd34d]`}>
              Chat too long: older parts may be missing
            </span>
          )}
          {flags.cutOff && onContinue && (
            <button
              type="button"
              onClick={onContinue}
              className="rounded-full border border-[#22d3ee]/60 px-2.5 py-0.5 text-xs font-medium text-[#a5f3fc] transition-all duration-300 hover:bg-[#164e63]"
            >
              Continue
            </button>
          )}
        </div>
      )}
      {memoryUsed.length > 0 && (
        <details className="w-full pl-11 text-[11px] text-[#9ca3af]" data-testid="memory-used">
          <summary className="cursor-pointer list-none text-[#67e8f9]">From memory ({memoryUsed.length})</summary>
          <ul className="mt-1 list-disc pl-5">
            {memoryUsed.map((u) => <li key={u.id}>{u.kind === 'episode' ? 'earlier: ' : ''}{u.text}</li>)}
          </ul>
        </details>
      )}
      {hasSources && (
        <div className="w-full pl-11 animate-fadeIn">
          <div className="mt-2 max-w-[65%] rounded-xl border border-[#374151] bg-gradient-to-br from-[#0a0e14]/90 to-[#0f1419]/90 px-3 py-2.5 text-xs text-[#9ca3af] shadow-md backdrop-blur">
            <div className="mb-2 text-[11px] font-bold uppercase tracking-wider text-[#22d3ee]">
              Sources
            </div>
            <div className="space-y-1.5">
              {sources.map((src, index) => {
                // P2.8: "auth-flow.pdf p.3", "store.js L10-L42"; older answers only have the file name.
                const fileLabel = src?.label || src?.file || 'Unknown file';
                const kindLabel = src?.kind || 'document';
                const rawPreview = typeof src?.preview === 'string' ? src.preview : '';
                const trimmedPreview = rawPreview.trim();
                const previewText =
                  trimmedPreview.length > 0
                    ? trimmedPreview.length > 200
                      ? `${trimmedPreview.slice(0, 200)}…`
                      : trimmedPreview
                    : 'No preview available.';

                return (
                  <details
                    key={`${fileLabel}-${index}`}
                    className="group rounded-lg border border-transparent px-2 py-1.5 text-[11px] hover:border-[#22d3ee]/50 hover:bg-[#0a0e14]/50 cursor-pointer transition-all duration-300"
                  >
                    <summary className="flex list-none items-center justify-between gap-2 text-[11px] text-[#e5e7eb]">
                      <span className="truncate font-medium">{fileLabel}</span>
                      <span className="flex items-center gap-1 text-[10px] text-[#9ca3af]">
                        <span className="rounded-full border border-[#374151] px-1.5 py-0.5 uppercase tracking-wide">
                          {kindLabel}
                        </span>
                        <span className="text-[#6b7280] group-open:rotate-180 transition-transform">
                          ▾
                        </span>
                      </span>
                    </summary>
                    <div className="mt-1.5 whitespace-pre-wrap break-words text-[11px] text-[#d1d5db]">
                      {previewText}
                    </div>
                  </details>
                );
              })}
            </div>
          </div>
        </div>
      )}
      {showTimestamp && timestamp && (
        <div
          className={`text-[10px] text-[#6b7280] ${isUser ? 'pr-11 text-right' : 'pl-11 text-left'
            }`}
        >
          {timestamp}
        </div>
      )}
    </div>
  );
}
