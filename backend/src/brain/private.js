// MASTER I 1B.5: what is private stays on the laptop, and it stays private: an answer made from his file, his screen or his memory is part of the
// chat's history, so from then on the whole chat stays here. Decided from stored facts, never by a model.

// "my exam", "about me", "do I have": with facts from his memory at hand, the question is about him
const ABOUT_HIM = /\b(?:my|mine|me|myself|i|i'm|i've|am i|our|us)\b/i;
export const asksAboutHim = (message) => ABOUT_HIM.test(message);

// meta of a stored answer
export const madeFromPrivate = (meta) => Boolean(meta && (meta.private || meta.screen || meta.memoryUsed?.length || meta.sources?.length));

// Tools whose results a big brain may see in a job of its own folder. Everything else (memory, clipboard, screen, open windows, his documents, any
// tool added later) makes the rest of the job private.
const OPEN_TOOLS = new Set(['write_file', 'read_file', 'list_dir', 'grep', 'run_shell', 'apply_patch', 'finish', 'todo', 'save_to', 'open_app', 'notify', 'media_key', 'open_path', 'clipboard_write']);
export const sawPrivate = (messages) => messages.some((m) => m.role === 'tool' && !OPEN_TOOLS.has(m.tool_name));
