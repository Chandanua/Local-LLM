// P3.4 (book 4.8): start a run and pick one of the recent runs.
import { useState } from 'react';
import { formatTimestamp } from '../lib/time.js';
import { statusLabel } from '../lib/runs.js';
import StatusChip from './StatusChip.jsx';

export default function RunPanel({ info, runs, selectedRunId, onStart, onSelect, starting, error }) {
  const [goal, setGoal] = useState('');
  const [workspace, setWorkspace] = useState('');
  const [mode, setMode] = useState('plan');

  const workspaces = info?.workspaces ?? [];
  const chosenWorkspace = workspace || workspaces[0] || '';
  const canStart = goal.trim().length > 0 && chosenWorkspace && !starting;

  const submit = async (event) => {
    event.preventDefault();
    if (!canStart) return;
    const ok = await onStart({ goal: goal.trim(), workspace: chosenWorkspace, mode });
    if (ok) setGoal('');
  };

  return (
    <aside className="flex w-full flex-col border-b border-[#1f2933] md:w-80 md:flex-shrink-0 md:border-b-0 md:border-r">
      <form onSubmit={submit} className="space-y-3 border-b border-[#1f2933] p-4">
        <h2 className="text-sm font-bold text-[#e5e7eb]">New run</h2>
        {info && !workspaces.length ? (
          <p className="rounded-lg border border-[#92400e] bg-[#451a03]/40 p-3 text-xs text-[#fcd34d]">
            No workspace is set up. Add WORKSPACES=E:\Projects\Local-LLM to backend\.env and restart the backend.
          </p>
        ) : null}
        <label className="block text-xs text-[#9ca3af]">
          Goal
          <textarea
            value={goal}
            onChange={(e) => setGoal(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) submit(e); }}
            rows={4}
            maxLength={4000}
            placeholder="Which file defines the /api/health route? Cite the line."
            className="mt-1 w-full resize-y rounded-lg border border-[#374151] bg-[#0a0e14] p-2 text-sm text-[#f3f4f6] placeholder:text-[#4b5563] focus:border-[#22d3ee] focus:outline-none"
          />
        </label>
        <div className="flex gap-2">
          <label className="block min-w-0 flex-1 text-xs text-[#9ca3af]">
            Workspace
            <select
              value={chosenWorkspace}
              onChange={(e) => setWorkspace(e.target.value)}
              disabled={!workspaces.length}
              className="mt-1 w-full truncate rounded-lg border border-[#374151] bg-[#0a0e14] p-2 text-xs text-[#f3f4f6] focus:border-[#22d3ee] focus:outline-none"
            >
              {workspaces.map((w) => <option key={w} value={w}>{w}</option>)}
            </select>
          </label>
          <label className="block text-xs text-[#9ca3af]">
            Mode
            <select
              value={mode}
              onChange={(e) => setMode(e.target.value)}
              className="mt-1 rounded-lg border border-[#374151] bg-[#0a0e14] p-2 text-xs text-[#f3f4f6] focus:border-[#22d3ee] focus:outline-none"
            >
              {(info?.modes ?? ['plan', 'act']).map((m) => <option key={m} value={m}>{m}</option>)}
            </select>
          </label>
        </div>
        <p className={`text-[11px] ${mode === 'auto' ? 'text-[#fcd34d]' : 'text-[#6b7280]'}`}>
          {mode === 'plan' ? 'Plan: it can only look (list, read and search files).' : null}
          {mode === 'act' ? 'Act: it can also change files and run commands, and asks you before each one.' : null}
          {mode === 'auto' ? `Auto: file changes go through without asking for ${info?.policy?.autoMaxMinutes ?? 30} minutes; commands still ask.` : null}
          {' Secrets (.env, keys) and anything outside the workspace are always blocked.'}
          {info?.agentModel ? ` Model: ${info.agentModel}.` : ''}
        </p>
        {error ? <p className="text-xs text-[#f87171]">{error}</p> : null}
        <button
          type="submit"
          disabled={!canStart}
          className="w-full rounded-3xl bg-gradient-to-r from-[#164e63] to-[#22d3ee] px-3 py-2 text-sm font-bold text-white transition-opacity disabled:cursor-not-allowed disabled:opacity-40"
        >
          {starting ? 'Starting...' : 'Start run'}
        </button>
      </form>

      <div className="min-h-0 flex-1 overflow-y-auto p-2">
        <p className="px-2 pb-2 text-[11px] font-bold uppercase tracking-wider text-[#6b7280]">Recent runs</p>
        {runs.length === 0 ? <p className="px-2 text-xs text-[#6b7280]">No runs yet.</p> : null}
        <ul className="space-y-1">
          {runs.map((run) => (
            <li key={run.id}>
              <button
                type="button"
                onClick={() => onSelect(run.id)}
                aria-label={`${run.goal} (${statusLabel(run.status)})`}
                className={`w-full rounded-md px-3 py-2 text-left transition-colors ${run.id === selectedRunId ? 'bg-[#111827]' : 'hover:bg-[#0b1120]'}`}
              >
                <span className="line-clamp-2 text-[13px] text-[#e5e7eb]">{run.goal}</span>
                <span className="mt-1 flex items-center justify-between gap-2">
                  <StatusChip status={run.status} small />
                  <span className="text-[10px] text-[#6b7280]">{formatTimestamp(run.started_at)}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </aside>
  );
}
