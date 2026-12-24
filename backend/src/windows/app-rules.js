// MASTER I 3.6: what the hands may touch in his apps, by code. closedApp: windows nobody but he uses (passwords, banks, Windows' guards, places where words become commands, Jarvis himself).
// closedStep: single steps that would get round another rule. bigIn: what a press does, so that sending, deleting and installing are asked first (permissions/switches.js).
import path from 'node:path';

const GUARDS = /^(?:securityhealth\w*|sechealthui|consent|credentialuibroker|credwiz|logonui|lockapp|certmgr|mmc|regedit|gpedit|msconfig|taskmgr|useraccountcontrolsettings|optionalfeatures|systempropertiesadvanced|dxdiag|perfmon|resmon|eventvwr|msinfo32)$/;
// a word typed here is a command: those go through run_shell and change_windows, which are checked
const COMMANDS = /^(?:powershell(?:_ise)?|pwsh|cmd|conhost|openconsole|windowsterminal|wt|bash|wsl\w*|ubuntu\w*|debian|mintty|git-bash|putty|kitty|winscp|mobaxterm|alacritty|wezterm\S*|hyper|tabby|warp|code(?: - insiders)?|codium|vscodium|cursor|windsurf|zed|devenv|rider64|idea64|pycharm64|webstorm64|studio64|clion64|goland64|sublime_text|eclipse|jupyter\S*|docker desktop|vmware\S*|virtualbox\S*|mstsc|teamviewer\S*|anydesk|rustdesk|autohotkey\S*)$/;
const PASSWORDS = /^(?:1password|bitwarden|keepass(?:xc)?|lastpass|dashlane|nordpass|enpass|roboform|proton ?pass|exodus|electrum|ledger live|trezor suite|authy\S*|winauth)$/;
const SELF = /^(?:jarvis|electron|claude)$/;
const CLOSED_TITLE = /\b(?:windows security|user account control|credential manager|registry editor|administrator:|task scheduler|authenticator|password manager|passwords? - |vault)\b/i;
const MONEY_TITLE = /\b(?:net ?banking|internet banking|online banking|\w*bank|upi|paypal|phonepe|google pay|gpay|paytm|razorpay|stripe checkout|check ?out|payment|wallet|zerodha|groww|coinbase|binance)\b/i;

const KINDS = [
  ['calm', /^(?:notepad|calculator\w*|winword|excel|powerpnt|mspaint|vlc|wordpad|write|photos|soffice\S*|onenote|wmplayer|media ?player|spotify|sumatrapdf|acrord32|acrobat)$/],
  ['talk', /^(?:whatsapp\S*|telegram|signal|discord|slack|teams|ms-teams|outlook|olk|hxoutlook|thunderbird|skype|zoom|messenger|instagram|viber|wechat|element)$/],
  ['browser', /^(?:chrome|msedge|firefox|brave|opera|vivaldi|arc|chromium|librewolf|zen)$/], ['settings', /^(?:systemsettings|control|rundll32)$/], ['files', /^explorer$/], ['store', /^(?:winstore\S*|microsoft store|appinstaller|msiexec|setup\S*|\S*install\S*)$/],
];
// Windows 11 shows many of its own apps inside "ApplicationFrameHost": there the title says which one it is
export function kindOfApp(win) {
  const app = String(win?.app ?? '').toLowerCase(); const name = app === 'applicationframehost' ? String(win?.title ?? '').toLowerCase().split(/ [-–—] /).at(-1).trim() : app;
  return name === 'settings' ? 'settings' : KINDS.find(([, r]) => r.test(name))?.[0] ?? 'other';
}
// -> null or why nobody but he uses this window
export function closedApp(win, { port } = {}) {
  const app = String(win?.app ?? '').toLowerCase(); const title = String(win?.title ?? '');
  if (SELF.test(app) || /^jarvis\b/i.test(title) || (port && title.includes(`localhost:${port}`))) return 'Jarvis does not press his own buttons.';
  if (GUARDS.test(app) || CLOSED_TITLE.test(title)) return 'This window guards Windows. Only he uses it.';
  if (PASSWORDS.test(app)) return 'Passwords and wallets are only for him.';
  if (COMMANDS.test(app)) return 'What is typed in this app can become a command. Use run_shell in the box, change_windows or run_in_project instead.';
  if (app === 'explorer' && /^(?:run|program manager)$/i.test(title)) return 'What is typed here can become a command.';
  if (MONEY_TITLE.test(title)) return 'Banks and payments are only for him.';
  return null;
}

const PROGRAM = /\.(?:exe|com|bat|cmd|ps1|psm1|vbs|vbe|js|jse|wsf|wsh|hta|msi|msix\w*|appx\w*|scr|pif|cpl|lnk|url|scf|reg|inf|jar|dll|sys|msc|gadget|chm|library-ms|settingcontent-ms|application)[\s."]*$/i;
const FILE_FIELD = /^(?:file ?name|save as|folder|address)\b/i;
// One step in a window that is open to him. -> null or why not. lock: the locks for paths.
export function closedStep({ win, element, action, text, key }, { lock = () => null } = {}) {
  const kind = kindOfApp(win); const name = String(element?.name ?? ''); const title = String(win?.title ?? '');
  const goes = action === 'click' || action === 'open' || (action === 'key' && /^(?:enter|space)$/i.test(String(key ?? '')));
  if (kind === 'files') {
    if (action === 'open' || (action === 'key' && /^enter$/i.test(String(key))) || (action === 'click' && /^(?:open(?! (?:in )?new)|run|edit|print|install|extract|mount)\b/i.test(name))) return 'Opening from here could start a program. Use open_path for a file, look_in_folder for a folder.';
    if (action === 'type' && /address|path/i.test(name)) return 'What is typed here can become a command. Use look_in_folder.';
  }
  if (action === 'key' && /ctrl\s*\+\s*v$/i.test(String(key ?? '').trim())) return 'What lies on his clipboard is not pasted. Use action type with the words.'; // (it could be anything, a password too)
  if (goes && /\b(?:confirm save as|replace or skip|confirm file replace)\b/i.test(title) && /^(?:yes|replace|ok)\b/i.test(name)) return 'A file that is there is never replaced. Choose another name.';
  if (goes && /\b(?:enable (?:content|macros|editing)|macros?|visual basic|trust (?:this|center)|run anyway|more info|always allow|turn off (?:protection|firewall))\b/i.test(name)) return 'This would open a guard of Windows or Office. Only he does that.';
  if (action === 'type') {
    const t = String(text ?? '');
    if (FILE_FIELD.test(name)) { if (PROGRAM.test(t)) return 'Programs and shortcuts are not saved or opened this way.'; if (/[\\/]/.test(t)) { const l = lock(path.win32.resolve(t.replaceAll('"', '')), { write: true }); if (l) return l.reason; } }
    if (String(win?.app ?? '').toLowerCase() === 'excel' && t.split(/[\n\t]/).some((c) => /^\s*[=+@-]/.test(c) && /\||webservice|hyperlink|call\s*\(|register|exec\s*\(|rtd\s*\(|https?:/i.test(c))) return 'A formula that reaches out of the sheet is not typed.';
  }
  return null;
}

const DELETES = /^\W*(?:delete|remove|trash|discard|erase|clear (?:all|chat|history)|empty|move to (?:the )?(?:recycle )?bin|don'?t save)\b/i;
const POWER = /^\W*(?:shut ?down|restart|reboot|sign out|log ?off|hibernate)\b/i;
const INSTALLS = /^\W*(?:install|uninstall|update(?: all)?|get|upgrade|repair|modify|next|finish)\b/i;
const ACTS = /^(?:Button|SplitButton|MenuItem|CheckBox|RadioButton|ComboBox|Slider|Spinner)$/;
// The big thing a step does in this app, or null. sends(name): the same words that make a click on a web page a sending one.
export function bigIn({ kind, action, text, key, element, focus }, sends) {
  const it = action === 'key' ? focus : element; const name = String(it?.name ?? '').trim(); const k = String(key ?? '').toLowerCase();
  if (!['click', 'open', 'type', 'key'].includes(action)) return null; // only looking
  const away = kind === 'talk' ? 'msg' : 'form';
  if (action === 'type') return kind === 'settings' ? 'win' : /\n/.test(String(text ?? '')) && !['calm', 'files'].includes(kind) ? away : null; // a new line sends in most chats
  if (action === 'key' && !['enter', 'space', 'delete'].includes(k)) return null;
  if (k === 'delete') return kind === 'calm' || /^(?:Edit|Document|ComboBox)$/.test(it?.role ?? '') ? null : 'del';
  if (k === 'enter' && /^(?:Edit|Document|ComboBox|DataItem)$/.test(it?.role ?? 'Edit')) return kind === 'calm' ? null : kind === 'settings' ? 'win' : away;
  if (k === 'space' && /^(?:Edit|Document)$/.test(it?.role ?? '')) return null;
  if (POWER.test(name)) return 'pow';
  if (DELETES.test(name)) return 'del';
  if (kind === 'store' && INSTALLS.test(name)) return 'inst';
  if (/^\W*(?:un)?install\b/i.test(name)) return 'inst';
  if (kind === 'settings' && ACTS.test(it?.role ?? '')) return 'win';
  if (sends(name)) return away;
  if (!name && ACTS.test(it?.role ?? 'Button') && kind !== 'calm') return sends(String(it?.key ?? '').replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[_-]/g, ' ')) || !it?.key ? away : null; // a button without a name: nobody knows what it does
  return null;
}
