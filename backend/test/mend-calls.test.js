// Second Offline exam, 24 December: the slides job ended after 18 answers that were all the same: list_dir without a path. What a call can only mean is put
// right by code; what is really missing is asked for by its name.
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { checkCalls, parseToolCalls } from '../src/agent/toolcalls.js';
import { createRegistry, defineTool } from '../src/tools/registry.js';
import { READ_ONLY_TOOLS } from '../src/tools/readonly.js';

const tool = (name, inputSchema) => defineTool({ name, description: name, inputSchema: z.object(inputSchema), readOnly: true, execute: async () => ({}) });
const registry = createRegistry([...READ_ONLY_TOOLS,
  tool('write_file', { path: z.string().describe('File path, for example "notes/plan.md"'), content: z.string().describe('The whole text of the file'), createDirs: z.boolean().optional() }),
  tool('run_shell', { command: z.string(), timeoutSec: z.number().int().optional() }),
  tool('save_to', { path: z.string(), place: z.enum(['desktop', 'documents', 'downloads']), name: z.string().optional() }),
  tool('rename_files', { path: z.string(), pattern: z.string(), only: z.array(z.string()).optional() }),
], { exposeFor: () => ['*'] });
const ask = (name, args) => checkCalls({ message: { tool_calls: [{ function: { name, arguments: args } }] } }, registry, 'auto');
const args = (name, given) => { const { calls, problems } = ask(name, given); expect(problems, `${name} ${JSON.stringify(given)}`).toEqual([]); return calls[0].args; };

describe('a call whose meaning is plain', () => {
  it('list_dir without a folder is this folder', () => { expect(args('list_dir', {})).toEqual({ path: '.' }); expect(args('list_dir', { path: '' })).toEqual({ path: '.' }); });
  it('finish needs only what became of it and the words for him', () => {
    expect(args('finish', { status: 'done', summary: 'The letter is on your Desktop.' })).toEqual({ status: 'done', summary: 'The letter is on your Desktop.', changed_files: [], evidence: [], verification: 'not_run' });
    expect(args('finish', { status: 'completed', message: 'ok then' })).toMatchObject({ status: 'done', summary: 'ok then' });
    expect(ask('finish', { summary: 'x' }).problems[0]).toContain('"status" is missing'); // what became of it is never guessed
  });
  it('the right thing under another name', () => {
    expect(args('write_file', { file_path: 'a.py', file_text: 'print(1)' })).toEqual({ path: 'a.py', content: 'print(1)' });
    expect(args('run_shell', { cmd: 'ls' })).toEqual({ command: 'ls' }); expect(args('grep', { query: 'total' })).toMatchObject({ pattern: 'total' });
    expect(args('list_dir', { directory: 'sub' })).toEqual({ path: 'sub' });
  });
  it('never two at once: with two that could be meant it asks', () => { expect(ask('write_file', { file_path: 'a.py', filename: 'b.py', content: 'x' }).problems[0]).toContain('"path" is missing'); });
  it('a known argument is never taken for another one', () => { expect(ask('save_to', { name: 'a.docx', place: 'desktop' }).problems[0]).toContain('"path" is missing'); });
  it('a number, a yes and a list written as text, a word in capitals', () => {
    expect(args('run_shell', { command: 'ls', timeoutSec: '30' })).toEqual({ command: 'ls', timeoutSec: 30 }); expect(args('write_file', { path: 'a', content: 'b', createDirs: 'true' })).toMatchObject({ createDirs: true });
    expect(args('rename_files', { path: 'a', pattern: 'x', only: '["b.jpg","c.jpg"]' })).toMatchObject({ only: ['b.jpg', 'c.jpg'] }); expect(args('rename_files', { path: 'a', pattern: 'x', only: 'b.jpg' })).toMatchObject({ only: ['b.jpg'] });
    expect(args('save_to', { path: 'a.docx', place: 'Desktop' })).toMatchObject({ place: 'desktop' }); expect(args('write_file', { path: 'a.txt', content: 42 })).toMatchObject({ content: '42' });
    expect(args('run_shell', { command: 'ls', timeoutSec: null })).toEqual({ command: 'ls' });
  });
  it('text that only looks like a number stays text, and a wrong number is no number', () => {
    expect(args('write_file', { path: 'a.txt', content: '42' })).toMatchObject({ content: '42' }); expect(ask('run_shell', { command: 'ls', timeoutSec: 'soon' }).problems[0]).toContain('"timeoutSec" must be a whole number, not "soon"');
  });
});

describe('what is really missing is asked for by its name', () => {
  it('says what belongs there and what came instead', () => {
    const [p] = ask('write_file', { path: 'letter.md', name: 'x' }).problems;
    expect(p).toContain('write_file'); expect(p).toContain('"content" is missing: The whole text of the file'); expect(p).toContain('You gave: path, name'); expect(p).not.toContain('Invalid input');
  });
  it('a word that is not on the list', () => { expect(ask('save_to', { path: 'a', place: 'moon' }).problems[0]).toContain('"place" must be one of desktop, documents, downloads'); });
  it('a mended call counts as not right at once, and the model is not asked again', async () => {
    const reply = { message: { tool_calls: [{ function: { name: 'run_shell', arguments: { cmd: 'ls' } } }] } };
    const r = await parseToolCalls(reply, { registry, mode: 'auto', reask: () => { throw new Error('asked again'); } });
    expect(r).toMatchObject({ valid: false, reasked: false, calls: [{ name: 'run_shell', args: { command: 'ls' } }] });
  });
});

describe('what the model is told about the tools', () => {
  it('still reads that these arguments belong to the call, without noise', () => {
    const list = registry.schemas('auto').find((t) => t.function.name === 'list_dir').function.parameters; expect(list.required).toEqual(['path']); expect(JSON.stringify(list)).not.toContain('"default"');
    expect(registry.schemas('auto').find((t) => t.function.name === 'finish').function.parameters.required).toEqual(['status', 'summary', 'changed_files', 'evidence', 'verification']);
  });
});
