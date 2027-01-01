import { isValidElement, memo, useEffect, useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import rehypeHighlight from 'rehype-highlight';
import remarkGfm from 'remark-gfm';

// Assistant answers as Markdown (P2.4, audit M27). Raw HTML is never enabled: it shows as text. The look (.md) and the colours of code (.hljs-*) are in look/shell.css.
const ENDINGS = { javascript: 'js', js: 'js', jsx: 'jsx', typescript: 'ts', ts: 'ts', tsx: 'tsx', python: 'py', py: 'py', html: 'html', xml: 'xml', css: 'css', json: 'json', yaml: 'yml', yml: 'yml', bash: 'sh', sh: 'sh', shell: 'sh', powershell: 'ps1', ps1: 'ps1', bat: 'bat', sql: 'sql', java: 'java', c: 'c', cpp: 'cpp', 'c++': 'cpp', csharp: 'cs', cs: 'cs', go: 'go', rust: 'rs', rs: 'rs', php: 'php', ruby: 'rb', rb: 'rb', kotlin: 'kt', swift: 'swift', r: 'r', markdown: 'md', md: 'md', csv: 'csv', ini: 'ini', toml: 'toml' };

function CodeBlock({ children }) {
  const pre = useRef(null);
  const timer = useRef(null);
  const [copied, setCopied] = useState(false);
  const language = (isValidElement(children) && /language-([\w+#.-]+)/.exec(children.props.className ?? '')?.[1]) || 'text';
  useEffect(() => () => clearTimeout(timer.current), []);

  const code = () => pre.current.textContent.replace(/\n$/, '');
  const copy = async () => {
    try { await navigator.clipboard.writeText(code()); } catch (err) { console.error('Failed to copy:', err); return; }
    setCopied(true);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopied(false), 2000);
  };
  const save = () => {
    const url = URL.createObjectURL(new Blob([`${code()}\n`], { type: 'text/plain' }));
    const a = Object.assign(document.createElement('a'), { href: url, download: `code.${ENDINGS[language.toLowerCase()] ?? 'txt'}` });
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  return (
    <div className="codebox">
      <div className="ch"><span data-testid="code-language">{language}</span><button type="button" onClick={copy}>{copied ? 'Copied' : 'Copy'}</button><button type="button" onClick={save}>Save</button></div>
      <pre ref={pre}>{children}</pre>
    </div>
  );
}

const COMPONENTS = {
  pre: ({ children }) => <CodeBlock>{children}</CodeBlock>,
  a: ({ children, href, title }) => <a href={href} title={title} target="_blank" rel="noopener noreferrer">{children}</a>,
  // Never fetched: a picture address written by the model (or by a document it read) could carry chat text to
  // another server without a click.
  img: ({ src, alt }) => <span className="hint">[image not loaded{alt ? `: ${alt}` : ''} - {src}]</span>,
  table: ({ children }) => <div className="overflow-x-auto"><table>{children}</table></div>,
};
const REMARK = [remarkGfm];
const REHYPE = [rehypeHighlight];

function MessageMarkdown({ content }) {
  return <div className="md"><ReactMarkdown remarkPlugins={REMARK} rehypePlugins={REHYPE} components={COMPONENTS}>{content}</ReactMarkdown></div>;
}

export default memo(MessageMarkdown);
