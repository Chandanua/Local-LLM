// P5.3: the sentence the assistant says out loud when a run needs your OK ("Should I write the file backend/test/x.test.js?").
// Built here from the tool name and its checked arguments, never by the model, so a run cannot put its own words into a question
// you are about to answer "yes" to. Short, plain, no Markdown (it goes to the voice and to the overlay).
const clean = (value, max) => {
  const text = String(value ?? '').replace(/[\r\n\t]+/g, ' ').replace(/[`*_#<>[\]{}|\\]/g, '').replace(/\s+/g, ' ').trim();
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}...` : text;
};

// MASTER I 1B.2: the one question of a job that needs the web while he is offline by choice.
export const offlineQuestion = (tool) => `You are offline by choice. ${tool === 'open_path' ? 'Open this web page?' : 'Look this one up?'}`;

export function approvalQuestion(tool, args = {}) {
  switch (tool) {
    case 'write_file': return `Should I write the file ${clean(args.path, 90) || 'you named'}?`;
    case 'apply_patch': return `Should I change the file ${clean(args.path, 90) || 'you named'}?`;
    case 'run_shell': return `Should I run the command ${clean(args.command, 80) || 'shown on screen'}${args.cwd ? ` in ${clean(args.cwd, 40)}` : ''}?`;
    case 'memory_remember': return 'Should I remember that?';
    case 'screenshot': return 'Should I look at your screen?';
    case 'open_app': return `Should I open ${clean(args.name, 40) || 'that app'}?`;
    case 'open_path': return `Should I open ${clean(args.target, 90) || 'that'}?`;
    case 'clipboard_read': return 'Should I read your clipboard?';
    case 'clipboard_write': return 'Should I put that text on your clipboard?';
    default:
      if (/^browser_/.test(String(tool))) return `Should I use the browser to ${clean(String(tool).slice(8).replace(/_/g, ' '), 40)}?`;
      return `Should I use the tool ${clean(String(tool).replace(/_/g, ' '), 50)}?`;
  }
}
