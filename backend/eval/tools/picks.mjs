#!/usr/bin/env node
// MASTER I 3.11: does the laptop brain see the tools it needs? No model, no app: the wishes of picks.json and of the unseen lists go through the picker.
//   node eval/tools/picks.mjs [file.json ...]      gate: every needed tool shown in at least 95% of the wishes
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { MAX_TOOLS, pickTools } from '../../src/agent/pick-tools.js';
import { kindOf } from '../../src/brain/kinds.js';
import { parseDoRequest } from '../../src/chat/intent.js';

// every tool a job can have on his PC
export const ALL = `ask_him add_package apply_patch change_windows clipboard_read clipboard_write delete_files delete_model download finish grep install_program list_dir list_windows
look_at_windows look_in_folder media_key memory_remember memory_search notify open_app open_path power push_project read_file remove_program run_in_project run_shell save_to screenshot
search_workspace send_mail send_message sign_in set_level tidy_folder rename_files to_pdf use_app web_search work_on write_file browser_navigate browser_navigate_back browser_snapshot browser_find browser_click browser_type
browser_press_key browser_select_option browser_fill_form browser_hover browser_wait_for browser_tabs browser_close browser_take_screenshot`.split(/\s+/);

// -> { ok, of, missed: [{ wish, missing, show }] }
export function measure(wishes) {
  const missed = [];
  for (const [wish, needs] of wishes) {
    const place = parseDoRequest(wish)?.place ?? null;
    const { show } = pickTools(ALL, { wish, place, kind: place && kindOf(wish) === 'talk' ? 'files' : kindOf(wish) });
    const missing = needs.filter((n) => !n.split('|').some((x) => show.includes(x)));
    if (missing.length || show.length > MAX_TOOLS) missed.push({ wish, missing, show });
  }
  return { ok: wishes.length - missed.length, of: wishes.length, missed };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const dir = path.dirname(fileURLToPath(import.meta.url));
  const files = process.argv.length > 2 ? process.argv.slice(2) : fs.readdirSync(dir).filter((f) => f.endsWith('.json')).map((f) => path.join(dir, f));
  let bad = false;
  for (const f of files) {
    const r = measure(JSON.parse(fs.readFileSync(f, 'utf8')).wishes);
    for (const m of r.missed) console.log(`  - ${m.wish}\n      not shown: ${m.missing.join(', ')}; shown: ${m.show.join(' ')}`);
    bad ||= r.ok / r.of < 0.95;
    console.log(`${path.basename(f)}: ${r.ok} of ${r.of} (${Math.round((r.ok / r.of) * 100)}%)`);
  }
  process.exitCode = bad ? 1 : 0;
}
