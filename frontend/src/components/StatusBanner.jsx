// A slim bar at the top of the chat area. First draft by a free cloud worker, restyled by Claude.
export default function StatusBanner({ message, severity = 'error' }) {
  if (!message) return null;
  const isError = severity === 'error';

  return (
    <div
      role={isError ? 'alert' : 'status'}
      className={`flex w-full items-center justify-center gap-2 border-b px-4 py-1.5 text-xs animate-fadeIn ${
        isError ? 'border-[#7f1d1d] bg-[#1f0a0a] text-[#fecaca]' : 'border-[#78350f] bg-[#1c1407] text-[#fde68a]'
      }`}
    >
      <span className={`h-2 w-2 flex-shrink-0 rounded-full ${isError ? 'bg-[#dc2626]' : 'bg-[#f59e0b]'}`} />
      <span>{message}</span>
    </div>
  );
}
