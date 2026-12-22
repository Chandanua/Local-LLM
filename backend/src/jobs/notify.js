// P4.3 (book 8.5.3 host template "notify"): a Windows notification with a title and a body, each capped at 200
// characters. The PowerShell script is fixed text; the title and body reach it only through environment variables,
// so nothing the user or a model writes can become part of the script. A Windows toast through BurntToast when that
// module is installed, otherwise a Windows Forms balloon from the notification area.
import { spawn as nodeSpawn } from 'node:child_process';
import { minimalEnv } from '../sandbox/start-apps.js';

export const NOTIFY_MAX = 200;

const SCRIPT = [
  "$ErrorActionPreference = 'Stop'",
  '$t = $env:LLM_NOTIFY_TITLE; $b = $env:LLM_NOTIFY_BODY',
  'if (Get-Module -ListAvailable -Name BurntToast) {',
  '  Import-Module BurntToast; New-BurntToastNotification -Text $t, $b; Write-Output "toast"; exit 0',
  '}',
  'Add-Type -AssemblyName System.Windows.Forms; Add-Type -AssemblyName System.Drawing',
  '$n = New-Object System.Windows.Forms.NotifyIcon',
  '$n.Icon = [System.Drawing.SystemIcons]::Information',
  '$n.BalloonTipTitle = $t; $n.BalloonTipText = $b; $n.Visible = $true',
  '$n.ShowBalloonTip(10000); Start-Sleep -Seconds 8; $n.Dispose(); Write-Output "balloon"',
].join('\n');

// Control characters out, one line, capped; never empty (a balloon with no text throws).
const printable = (text) => [...String(text ?? '')].map((c) => (c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127 ? ' ' : c)).join('');
export const clean = (text, fallback) => (printable(text).replace(/\s+/g, ' ').trim() || fallback).slice(0, NOTIFY_MAX);

export function createNotifier({ spawn = nodeSpawn, platform = process.platform, timeoutMs = 30000, log = console } = {}) {
  // -> { ok, method: 'toast' | 'balloon' | 'none', error? }. Never throws.
  return function notify({ title, body }) {
    const t = clean(title, 'Local-LLM');
    const b = clean(body, '(no text)');
    if (platform !== 'win32') {
      log.log?.(`[notify] (no Windows desktop) ${t}: ${b}`);
      return Promise.resolve({ ok: false, method: 'none', error: 'notifications need Windows' });
    }
    return new Promise((resolve) => {
      let out = '';
      let err = '';
      const child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', SCRIPT], {
        // never the backend's whole environment: it holds the API token
        env: { ...minimalEnv(), LLM_NOTIFY_TITLE: t, LLM_NOTIFY_BODY: b }, windowsHide: true,
      });
      const timer = setTimeout(() => child.kill(), timeoutMs);
      child.stdout?.on('data', (d) => { out += d; });
      child.stderr?.on('data', (d) => { err += d; });
      child.on('error', (e) => { clearTimeout(timer); resolve({ ok: false, method: 'none', error: e.message }); });
      child.on('close', (code) => {
        clearTimeout(timer);
        const method = /toast/.test(out) ? 'toast' : /balloon/.test(out) ? 'balloon' : 'none';
        if (code === 0 && method !== 'none') resolve({ ok: true, method });
        else resolve({ ok: false, method, error: (err.trim() || `powershell exited ${code}`).slice(0, 300) });
      });
    });
  };
}

export const NOTIFY_SCRIPT = SCRIPT; // tests: the script holds no user text
