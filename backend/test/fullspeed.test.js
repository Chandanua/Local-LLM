// Windows must not slow Jarvis down while nobody looks at his window.
import { describe, expect, it, vi } from 'vitest';
import { EventEmitter } from 'node:events';
import { createFullSpeed, script } from '../src/voice/fullspeed.js';
import { createStt } from '../src/voice/stt.js';
import { createTts } from '../src/voice/tts.js';

describe('full speed', () => {
  it('asks once for each program and hands over no secret', async () => {
    const run = vi.fn(async () => ({ ok: true }));
    const full = createFullSpeed({ platform: 'win32', env: { SystemRoot: 'C:\\Windows', API_TOKEN: 'secret' }, run });
    expect(await Promise.all([full(12), full(12), full(13)])).toEqual([true, true, true]);
    expect(run).toHaveBeenCalledTimes(2);
    expect(run.mock.calls[0]).toEqual([script(12), { SystemRoot: 'C:\\Windows' }]);
  });
  it('a "no" or a broken PowerShell stops nothing, and the next time it asks again', async () => {
    const run = vi.fn().mockRejectedValueOnce(new Error('blocked')).mockResolvedValueOnce({ ok: false }).mockResolvedValue({ ok: true });
    const full = createFullSpeed({ platform: 'win32', env: {}, run });
    expect([await full(5), await full(5), await full(5)]).toEqual([false, false, true]);
  });
  it('does nothing on other systems or for a number that is none', async () => {
    const run = vi.fn();
    expect([await createFullSpeed({ platform: 'linux', run })(5), ...(await Promise.all([undefined, 0, -1, '7; calc'].map(createFullSpeed({ platform: 'win32', run }))))]).toEqual([false, false, false, false, false]);
    expect(run).not.toHaveBeenCalled();
  });
  it('the hearing program gets it when Jarvis starts it, the voice when it is loaded', async () => {
    const fullSpeed = vi.fn();
    let up = false;
    const stt = createStt({ url: 'http://127.0.0.1:9', bin: 'x', model: 'x', fullSpeed, exists: () => true, isPortFree: async () => true, log: {},
      spawn: () => { up = true; return Object.assign(new EventEmitter(), { pid: 4711, kill() {} }); }, fetchImpl: async () => { if (!up) throw new Error('down'); return {}; } });
    await stt.ensure();
    stt.stop();
    const tts = createTts({ modelFile: 'x', exists: () => true, fullSpeed, workerFactory: () => { const w = new EventEmitter(); w.postMessage = (m) => queueMicrotask(() => w.emit('message', { id: m.id, type: 'audio', samples: new Float32Array(10), rate: 24000, ms: 1 })); w.terminate = () => {}; return w; } });
    await tts.synthesize('Hello.');
    await tts.synthesize('Again.');
    tts.stop();
    expect(fullSpeed.mock.calls).toEqual([[4711], [process.pid]]);
  });
});
