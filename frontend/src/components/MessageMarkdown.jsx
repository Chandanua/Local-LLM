import { isValidElement, memo, useEffect, useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import rehypeHighlight from 'rehype-highlight';
import remarkGfm from 'remark-gfm';
import 'highlight.js/styles/github-dark.css';

// Assistant answers as Markdown (P2.4, audit M27). Raw HTML is never enabled: it shows as text.
// First draft by a free cloud worker from a plain-language spec; Claude moved the code block into its own
// component (the draft used hooks inside a render function) and fixed what Copy reads.

function CodeBlock({ children }) {
  const preRef = useRef(null);
  const timerRef = useRef(null);
  const [copied, setCopied] = useState(false);
  const language = (isValidElement(children) && /language-([\w+#.-]+)/.exec(children.props.className ?? '')?.[1]) || 'text';

  useEffect(() => () => clearTimeout(timerRef.current), []);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(preRef.current.textContent.replace(/\n$/, ''));
      setCopied(true);
      clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => setCopied(false), 2000);
    } catch (err) {
      console.error('Failed to copy:', err);
    }
  };

  return (
    <div className="not-prose my-3 min-w-0 overflow-hidden rounded-lg border border-[#374151] bg-[#0d1117]">
      <div className="flex items-center justify-between border-b border-[#374151] bg-[#161b22] px-3 py-1 text-[11px] text-[#9ca3af]">
        <span data-testid="code-language">{language}</span>
        <button
          type="button"
          onClick={copy}
          className="rounded border border-[#374151] px-2 py-0.5 text-[#e5e7eb] transition-colors hover:border-[#22d3ee]"
        >
          {copied ? 'Copied' : 'Copy'}
        </button>
      </div>
      <pre ref={preRef} className="min-w-0 overflow-x-auto whitespace-pre text-[13px] leading-6 [&>code]:block [&>code]:p-3">
        {children}
      </pre>
    </div>
  );
}

const COMPONENTS = {
  pre: ({ children }) => <CodeBlock>{children}</CodeBlock>,
  a: ({ children, href, title }) => (
    <a href={href} title={title} target="_blank" rel="noopener noreferrer">
      {children}
    </a>
  ),
  // Never fetched: a picture address written by the model (or by a document it read) could carry chat text to
  // another server without a click.
  img: ({ src, alt }) => (
    <span className="text-[#9ca3af]">
      [image not loaded{alt ? `: ${alt}` : ''} - {src}]
    </span>
  ),
  table: ({ children }) => (
    <div className="overflow-x-auto">
      <table>{children}</table>
    </div>
  ),
};
const REMARK = [remarkGfm];
const REHYPE = [rehypeHighlight];

function MessageMarkdown({ content }) {
  return (
    <div className="prose prose-invert prose-sm min-w-0 max-w-none break-words prose-code:before:content-none prose-code:after:content-none">
      <ReactMarkdown remarkPlugins={REMARK} rehypePlugins={REHYPE} components={COMPONENTS}>
        {content}
      </ReactMarkdown>
    </div>
  );
}

export default memo(MessageMarkdown);
