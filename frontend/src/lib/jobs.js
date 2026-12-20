// P4.3: the jobs API (reminders, scheduled runs, background indexing). Every call goes through the Vite proxy.
import { readApiError } from './apiError.js';

async function call(url, options) {
  const res = await fetch(url, options);
  if (!res.ok) throw Object.assign(new Error((await readApiError(res)).message), { status: res.status });
  return res.status === 204 ? null : res.json();
}
const post = (url, body) => call(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body ?? {}) });

export const listJobs = () => call('/api/jobs');
export const getJob = (id) => call(`/api/jobs/${encodeURIComponent(id)}`);
export const createJob = (body) => post('/api/jobs', body);
export const jobAction = (id, action) => post(`/api/jobs/${encodeURIComponent(id)}/${action}`);
export const deleteJob = (id) => call(`/api/jobs/${encodeURIComponent(id)}`, { method: 'DELETE' });

export const TYPE_NAMES = {
  reminder: 'Reminder',
  agent_run: 'Agent run',
  extract_facts: 'Memory',
  eval_suite: 'Eval',
  index_document: 'Indexing',
  workspace_index: 'Project',
};

// P4.4: the project folders of WORKSPACES and their index (a pass is a job; see the job rows for its progress).
export const listWorkspaceIndex = () => call('/api/workspaces/index');
export const indexWorkspace = (workspace, full = false) => post('/api/workspaces/index', { workspace, ...(full ? { full: true } : {}) });
export const forgetWorkspaceIndex = (workspace) => call(`/api/workspaces/index?workspace=${encodeURIComponent(workspace)}`, { method: 'DELETE' });
