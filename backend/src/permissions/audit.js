// P3.6 (book 8.4.4): one audit row per tool-call decision, appended BEFORE the tool runs (allow, deny, and every
// approval outcome, including timeouts and auto-mode conversions). After it ran, its execution fields (exit code,
// bytes out, duration) are filled in exactly once; migration 003a enforces that nothing else ever changes.
const now = () => new Date().toISOString();

export function createAudit(store) {
  return {
    // Returns the row id. args are the parsed arguments with resolved paths.
    record({ runId, stepN, toolCallId, tool, args, mode, ruleId = null, decision, resolution = null, resolvedBy = null, note = null }) {
      const info = store.run(`INSERT INTO audit (ts, run_id, step_n, tool_call_id, tool, args_json, mode, rule_id, decision,
        resolution, resolved_by, note) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      now(), runId, stepN, toolCallId, tool, JSON.stringify(args ?? {}), mode, ruleId, decision, resolution, resolvedBy, note);
      return Number(info.lastInsertRowid);
    },
    executed(id, { exitCode = null, bytesOut = null, durationMs = null }) {
      store.run('UPDATE audit SET exit_code = ?, bytes_out = ?, duration_ms = ? WHERE id = ?', exitCode, bytesOut, durationMs, id);
    },
    forRun: (runId) => store.all('SELECT * FROM audit WHERE run_id = ? ORDER BY id', runId),
  };
}
