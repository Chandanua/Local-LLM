// P3.4 (book 4.8): the Runs view. Start a run on the left, follow the selected run on the right.
import { useCallback, useEffect, useState } from 'react';
import { readApiError } from '../lib/apiError.js';
import { isActive } from '../lib/runs.js';
import RunPanel from './RunPanel.jsx';
import RunTimeline from './RunTimeline.jsx';

export default function RunsView() {
  const [info, setInfo] = useState(null);
  const [runs, setRuns] = useState([]);
  const [selectedRunId, setSelectedRunId] = useState(null);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState(null);

  const loadRuns = useCallback(async () => {
    try {
      const res = await fetch('/api/runs?limit=30');
      if (res.ok) setRuns((await res.json()).runs ?? []);
    } catch {
      // the health banner already says when the backend is down
    }
  }, []);

  useEffect(() => {
    fetch('/api/workspaces')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => setInfo(data ?? { workspaces: [], modes: ['plan', 'act'] }))
      .catch(() => setInfo({ workspaces: [], modes: ['plan', 'act'] }));
    loadRuns();
  }, [loadRuns]);

  // While a run in the list is still going, refresh the list now and then (the open run updates live).
  const anyActive = runs.some((r) => isActive(r.status));
  useEffect(() => {
    if (!anyActive) return undefined;
    const timer = setInterval(loadRuns, 5000);
    return () => clearInterval(timer);
  }, [anyActive, loadRuns]);

  const start = async (body) => {
    setStarting(true);
    setError(null);
    try {
      const res = await fetch('/api/runs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        setError((await readApiError(res)).message);
        return false;
      }
      const { runId } = await res.json();
      setSelectedRunId(runId);
      loadRuns();
      return true;
    } catch {
      setError('Could not reach the backend');
      return false;
    } finally {
      setStarting(false);
    }
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col md:flex-row">
      <RunPanel
        info={info}
        runs={runs}
        selectedRunId={selectedRunId}
        onStart={start}
        onSelect={setSelectedRunId}
        starting={starting}
        error={error}
      />
      {selectedRunId ? (
        <RunTimeline key={selectedRunId} runId={selectedRunId} onChanged={loadRuns} />
      ) : (
        <div className="flex flex-1 items-center justify-center p-6 text-sm text-[#6b7280]">
          Start a run, or pick one from the list to see its steps.
        </div>
      )}
    </div>
  );
}
