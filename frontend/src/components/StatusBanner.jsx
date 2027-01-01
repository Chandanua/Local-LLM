// A slim bar at the top of the chat area. First draft by a free cloud worker, restyled by Claude.
export default function StatusBanner({ message, severity = 'error' }) {
  if (!message) return null;
  const isError = severity === 'error';

  return (
    <div
      role={isError ? 'alert' : 'status'}
      className={`flex w-full items-center justify-center gap-2 border-b px-4 py-1.5 text-xs animate-fadeIn ${
        isError ? 'border-alert/40 bg-alert/10 text-alert' : 'border-warn/40 bg-warn/10 text-warn'
      }`}
    >
      <span className={`h-2 w-2 flex-shrink-0 rounded-full ${isError ? 'bg-alert' : 'bg-warn'}`} />
      <span>{message}</span>
    </div>
  );
}
