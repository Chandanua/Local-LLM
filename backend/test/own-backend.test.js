// TEACH 1: the app he uses runs a backend of its own; the settings file stays in the project folder.
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { loadConfig } from '../src/config/index.js';
import { ownBackend } from '../../desktop/src/lib/own-backend.mjs';

const R = path.resolve('/app/resources'); const P = path.resolve('/projects/jarvis'); const at = (...p) => path.join(R, ...p);
const look = (files) => ({ exists: (f) => f in files, read: (f) => { if (!(f in files)) throw new Error('ENOENT'); return files[f]; } });

describe('the packed app', () => {
  it('its own backend, his settings file', () => {
    const files = { [at('backend', 'server.js')]: '', [at('made-from.json')]: JSON.stringify({ source: P }) };
    expect(ownBackend(R, look(files))).toEqual({ dir: at('backend'), source: P, envFile: path.join(P, 'backend', '.env') });
  });
  it('an app without one asks the project folder as before', () => { expect(ownBackend(R, look({}))).toBeNull(); expect(ownBackend(undefined, look({}))).toBeNull(); });
  it('a missing, broken or odd note never points somewhere strange', () => {
    for (const note of [undefined, '{', '{}', '{"source":"..\\\\x"}', '{"source":7}']) {
      const files = { [at('backend', 'server.js')]: '', ...(note === undefined ? {} : { [at('made-from.json')]: note }) };
      expect(ownBackend(R, look(files))).toEqual({ dir: at('backend'), source: null, envFile: at('backend', '.env') });
    }
  });
  it('the backend works on the project it was made from', () => {
    const env = { API_TOKEN: 'x'.repeat(40) }; const c = loadConfig({ ...env, JARVIS_SOURCE_DIR: P });
    expect([c.sourceDir, c.agentSourceRepo]).toEqual([P, P]); expect(loadConfig(env).sourceDir).toBeNull(); expect(loadConfig({ ...env, JARVIS_SOURCE_DIR: P, AGENT_SOURCE_REPO: R }).agentSourceRepo).toBe(R);
  });
});
