-- P3.6 (book 8.4.3, 8.4.4): an audit row is appended before a tool runs; its execution fields (exit code, bytes out,
-- duration) are filled in once, after it ran. Every other column stays append-only, and a filled row is frozen.
DROP TRIGGER audit_no_update;
CREATE TRIGGER audit_fill_once BEFORE UPDATE ON audit
WHEN NEW.id IS NOT OLD.id OR NEW.ts IS NOT OLD.ts OR NEW.run_id IS NOT OLD.run_id OR NEW.step_n IS NOT OLD.step_n
  OR NEW.tool_call_id IS NOT OLD.tool_call_id OR NEW.tool IS NOT OLD.tool OR NEW.args_json IS NOT OLD.args_json
  OR NEW.mode IS NOT OLD.mode OR NEW.rule_id IS NOT OLD.rule_id OR NEW.decision IS NOT OLD.decision
  OR NEW.resolution IS NOT OLD.resolution OR NEW.resolved_by IS NOT OLD.resolved_by OR NEW.note IS NOT OLD.note
  OR OLD.duration_ms IS NOT NULL
BEGIN
  SELECT RAISE(ABORT, 'audit is append-only: only the execution fields of a new row can be filled in, once');
END;
