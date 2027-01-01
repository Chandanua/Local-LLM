// A thin strip at the top of the page, only while something is wrong.
export default function StatusBanner({ message, severity = 'error', children }) {
  if (!message) return null;
  const bad = severity === 'error';
  return <div role={bad ? 'alert' : 'status'} className={`strip ${bad ? 'bad' : ''}`}><span>{message}</span>{children}</div>;
}
