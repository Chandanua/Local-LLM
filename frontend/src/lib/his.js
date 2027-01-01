// What is his and is needed in several places: his profile (name) and the folders Jarvis knows.
import { call, createStore } from './store.js';

const store = createStore({ profile: null, folders: [], problem: '' });
export const useHis = store.use;
const from = (work, into) => work.then((d) => { store.set({ ...into(d), problem: '' }); return true; }, (e) => { store.set({ problem: e.message }); return false; });

// Nobody has told Jarvis the name yet: the profile then holds these words, which belong into a prompt and not on the page.
export const nameOf = (profile) => (profile?.name && profile.name !== 'the user' ? profile.name : '');
export const loadProfile = () => from(call('/api/profile'), (profile) => ({ profile }));
export const saveProfile = (patch) => from(call('/api/profile', 'PATCH', patch), (profile) => ({ profile }));
export const loadFolders = () => from(call('/api/folders'), ({ folders }) => ({ folders }));
export const pinFolder = (path, pinned) => from(call('/api/folders', 'POST', { path, pinned }), ({ folders }) => ({ folders }));
export const forgetFolder = (path) => from(call('/api/folders', 'POST', { path, forget: true }), ({ folders }) => ({ folders }));
// The window of Windows to pick a folder: only the app has it. -> 'ok' | 'closed' | the words of what went wrong
export async function addFolder() {
  const r = await window.desktop?.chooseFolder?.().catch((e) => ({ error: e.message })); if (!r) return 'closed';
  if (!r.ok) return r.error || 'closed';
  await loadFolders(); return 'ok';
}
