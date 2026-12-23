// MASTER I 3.6: what a command on Windows itself changes, in plain words and by code (the card never shows a brain's own words), and how it is put back.
import { commandLines, simpleCommands } from '../permissions/commands.js';
import { readLook } from './look.js';

const on = (v) => /^(?:1|0x0*1|\$?true|on|enabled?)$/i.test(String(v));
const clean = (v) => String(v ?? '').replace(/[^\p{L}\p{N} ._:/\\-]+/gu, '').trim();
// registry values he knows by another name
const VALUES = {
  appsuselighttheme: (v) => `switch your apps to the ${on(v) ? 'light' : 'dark'} look`, systemuseslighttheme: (v) => `switch Windows to the ${on(v) ? 'light' : 'dark'} look`,
  hidefileext: (v) => `${on(v) ? 'hide' : 'show'} the endings of file names`, hidden: (v) => `${on(v) ? 'show' : 'hide'} hidden files`, showsuperhidden: (v) => `${on(v) ? 'show' : 'hide'} protected system files`,
  taskbaral: (v) => `move the taskbar buttons to the ${on(v) ? 'middle' : 'left'}`, enabletransparency: (v) => `switch see-through windows ${on(v) ? 'on' : 'off'}`, showtaskviewbutton: (v) => `${on(v) ? 'show' : 'hide'} the task view button`,
  taskbarda: (v) => `${on(v) ? 'show' : 'hide'} the widgets button`, searchboxtaskbarmode: () => 'change the search box in the taskbar', wallpaper: () => 'change the desktop background', scoobesystemsettingenabled: () => 'change the Windows tips',
  globaluserdisabled: (v) => `switch background apps ${on(v) ? 'off' : 'on'}`, autogamemodeenabled: (v) => `switch game mode ${on(v) ? 'on' : 'off'}`, taskbarglomlevel: () => 'change how taskbar buttons are grouped', launchto: () => 'change what Explorer opens with',
};
// -Name x · -Name:x · by place
function named(words, names, place = -1) {
  const r = new RegExp(`^-(?:${names})(?::(.*))?$`, 'i');
  for (let k = 1; k < words.length; k += 1) { const m = r.exec(words[k]); if (m) return m[1] || words[k + 1]; }
  if (place < 0) return undefined;
  const plain = []; for (let k = 1; k < words.length; k += 1) { if (/^-[a-z]/i.test(words[k])) { if (words[k + 1] && !/^-[a-z]/i.test(words[k + 1]) && !/^-(?:force|passthru|confirm|whatif)$/i.test(words[k])) k += 1; } else plain.push(words[k]); }
  return plain[place];
}
const program = (w) => String(w ?? '').split(/[\\/]/).pop().toLowerCase().replace(/\.exe$/, '');
const regKey = (p) => String(p ?? '').replace(/^(?:microsoft\.powershell\.core\\)?registry::/i, '').replace(/^(hk[a-z]+):?\\+/i, (_m, h) => `${h.toUpperCase()}\\`).replace(/^HKEY_CURRENT_USER\\/i, 'HKCU\\').replace(/^HKEY_LOCAL_MACHINE\\/i, 'HKLM\\');

// One command -> what it does in a few words, or null: nobody here knows it.
function sayOne({ words }) {
  const p = program(words[0]); const rest = words.slice(1);
  switch (p) {
    case 'set-itemproperty': case 'sp': case 'new-itemproperty': {
      const name = named(words, 'name|n', 1); const value = named(words, 'value|v', 2);
      return VALUES[String(name).toLowerCase()]?.(value) ?? (name ? `set ${clean(name)} to ${clean(value) || 'nothing'} in the Windows settings` : null);
    }
    case 'reg': {
      const name = rest[rest.findIndex((w) => /^\/v$/i.test(w)) + 1]; const at = rest.findIndex((w) => /^\/d$/i.test(w));
      if (/^add$/i.test(rest[0]) && rest.some((w) => /^\/v$/i.test(w))) return VALUES[String(name).toLowerCase()]?.(rest[at + 1]) ?? `set ${clean(name)} to ${at < 0 ? 'nothing' : clean(rest[at + 1])} in the Windows settings`;
      return /^delete$/i.test(rest[0]) ? `remove ${clean(rest.some((w) => /^\/v$/i.test(w)) ? name : rest[1]?.split('\\').pop())} from the Windows settings` : null;
    }
    case 'remove-itemproperty': case 'rp': return `remove ${clean(named(words, 'name|n', 1))} from the Windows settings`;
    case 'stop-process': case 'kill': case 'spps': { const n = named(words, 'name|n'); const id = named(words, 'id', 0); return n ? `close the program ${clean(n)}` : id ? `close the program with the number ${clean(id)}` : null; }
    case 'taskkill': { const k = rest.findIndex((w) => /^\/(?:im|pid)$/i.test(w)); return k < 0 ? null : `close the program ${/pid/i.test(rest[k]) ? 'with the number ' : ''}${clean(rest[k + 1])}`; }
    case 'start-service': case 'stop-service': case 'restart-service': return `${p.split('-')[0]} the Windows service ${clean(named(words, 'name|n', 0))}`;
    case 'set-service': { const s = named(words, 'startuptype|starttype|st'); return s ? `set the Windows service ${clean(named(words, 'name|n', 0))} to ${clean(s).toLowerCase()}` : `change the Windows service ${clean(named(words, 'name|n', 0))}`; }
    case 'powercfg': {
      const a = rest.map((w) => w.toLowerCase()); const m = /^(monitor|standby|hibernate|disk)-timeout-(ac|dc)$/.exec(a[1] ?? '');
      if (/^[/-](?:change|x)$/.test(a[0] ?? '') && m) { const what = { monitor: 'the screen', standby: 'the PC', hibernate: 'the PC', disk: 'the disks' }[m[1]]; const when = m[2] === 'ac' ? 'when plugged in' : 'on battery'; return Number(a[2]) === 0 ? `never turn off ${what} ${when}` : `turn off ${what} after ${clean(a[2])} minutes ${when}`; }
      return /^[/-](?:s|setactive)$/.test(a[0] ?? '') ? 'change the power plan' : /^[/-](?:h|hibernate)$/.test(a[0] ?? '') ? `switch hibernation ${clean(a[1])}` : 'change the power settings';
    }
    case 'set-timezone': case 'tzutil': return `set the time zone to ${clean(named(words, 'id|name', 0) ?? rest.at(-1))}`;
    case 'set-date': return 'change the date or the clock';
    case 'set-culture': return `set the region to ${clean(named(words, 'cultureinfo', 0))}`;
    case 'set-winuserlanguagelist': return 'change the keyboard languages';
    case 'clear-dnsclientcache': return 'empty the list of known web addresses';
    case 'ipconfig': return /\/flushdns/i.test(rest[0]) ? 'empty the list of known web addresses' : /\/release/i.test(rest[0]) ? 'give back the network address' : /\/renew/i.test(rest[0]) ? 'get a new network address' : null;
    case 'set-dnsclientserveraddress': return `change the DNS servers of ${clean(named(words, 'interfacealias')) || 'a network card'}`;
    case 'disable-netadapter': case 'enable-netadapter': case 'restart-netadapter': return `${{ d: 'switch off', e: 'switch on', r: 'restart' }[p[0]]} the network card ${clean(named(words, 'name', 0))}`;
    case 'netsh': { const a = rest.join(' '); const w = /^wlan (connect|disconnect|delete profile|set hostednetwork)\b.*?(?:name=(.+?))?(?:\s+\w+=.*)?$/i.exec(a); return w ? { connect: `connect to the Wi-Fi ${clean(w[2])}`, disconnect: 'disconnect the Wi-Fi', 'delete profile': `forget the Wi-Fi ${clean(w[2])}` }[w[1].toLowerCase()] ?? null : null; }
    case 'register-scheduledtask': return `start something by itself at set times: ${clean(named(words, 'taskname', 0))}`;
    case 'unregister-scheduledtask': case 'disable-scheduledtask': case 'enable-scheduledtask': return `${{ u: 'remove', d: 'switch off', e: 'switch on' }[p[0]]} the planned task ${clean(named(words, 'taskname', 0))}`;
    case 'schtasks': { const k = rest.findIndex((w) => /^\/tn$/i.test(w)); const what = { '/create': 'start something by itself at set times:', '/delete': 'remove the planned task', '/run': 'start the planned task', '/end': 'stop the planned task', '/change': 'change the planned task' }[rest[0]?.toLowerCase()]; return what ? `${what} ${clean(rest[k + 1])}` : null; }
    case 'setx': return `set the environment variable ${clean(rest[0])}`;
    case 'new-item': case 'ni': case 'mkdir': case 'md': return /^(?:registry::|hk)/i.test(named(words, 'path|p', 0) ?? '') ? `add the entry ${clean(named(words, 'path|p', 0).split('\\').pop())} to the Windows settings` : `make ${clean((named(words, 'path|p', 0) ?? '').split(/[\\/]/).pop())}`;
    case 'set-printer': case '(get-printer': return 'change a printer';
    case 'remove-printer': return `remove the printer ${clean(named(words, 'name', 0))}`;
    case 'start-process': case 'saps': return `start ${clean((named(words, 'filepath', 0) ?? '').split(/[\\/]/).pop())}`;
    case 'rename-item': case 'ren': case 'rni': return `rename ${clean((named(words, 'path|literalpath', 0) ?? '').split(/[\\/]/).pop())}`;
    default: return null;
  }
}

// -> { looks, unreadable, say, count }
export function describe(command) {
  const lines = commandLines(command, { where: 'windows' });
  if (lines.includes('unknown')) return { unreadable: true, looks: false, lines };
  if (readLook(command).ok) return { looks: true, lines };
  const { commands } = simpleCommands(command, { windows: true });
  const said = commands.map(sayOne); const known = [...new Set(said.filter(Boolean))];
  const unknown = commands.filter((c, k) => !said[k] && commandLines(c.words.map((w) => (/\s/.test(w) ? `'${w.replaceAll("'", "''")}'` : w)).join(' '), { where: 'windows' }).some((l) => l !== 'pc')).length;
  const n = known.length + unknown;
  return { looks: false, lines, count: n, say: n === 1 ? known[0] ?? null : n > 1 ? (known.length === 2 && !unknown && `${known[0]} and ${known[1]}`.split(' ').length <= 11 ? `${known[0]} and ${known[1]}` : `change ${n} things in Windows`) : null, all: known };
}

const quote = (v) => `'${String(v).replaceAll("'", "''")}'`;
const KIND = { REG_SZ: 'String', REG_EXPAND_SZ: 'ExpandString', REG_DWORD: 'DWord', REG_QWORD: 'QWord', REG_BINARY: 'Binary', REG_MULTI_SZ: 'MultiString' };
// what "reg query" shows of a value -> the words that write it again, or null
function valueOf(type, raw) {
  if (type === 'REG_SZ' || type === 'REG_EXPAND_SZ') return quote(raw);
  if (type === 'REG_DWORD' || type === 'REG_QWORD') return /^0x[0-9a-f]{1,16}$/i.test(raw) ? BigInt(raw).toString() : null;
  if (type === 'REG_BINARY') return /^(?:[0-9a-f]{2})*$/i.test(raw) ? `([byte[]](${(raw.match(/../g) ?? []).map((b) => parseInt(b, 16)).join(',')}))` : null;
  return type === 'REG_MULTI_SZ' ? `@(${raw.split('\\0').map(quote).join(',')})` : null;
}
// Registry: the old value, or that there was none. With the cmdlet, not reg.exe: PowerShell 5.1 takes the inner quotes away from what it hands to a program. -> command or null
async function registryBack(key, name, look) {
  if (!key || !name || !/^(?:registry::)?hk/i.test(key) || /[*?[\]]/.test(key) || /[*?[\],]/.test(name) || /^\(default\)$/i.test(name)) return null; // several at once: not for sure
  const at = regKey(key); const r = await look(`reg query ${quote(at)} /v ${quote(name)}`); const where = `-LiteralPath ${quote(`Registry::${at}`)} -Name ${quote(name)}`;
  const m = new RegExp(`^ {4}${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} {4}(REG_\\w+)(?: {4}(.*?))?\\r?$`, 'im').exec(r.out ?? '');
  if (!m) return `Remove-ItemProperty ${where}`;
  const value = valueOf(m[1], m[2] ?? ''); return value === null ? null : `New-ItemProperty ${where} -PropertyType ${KIND[m[1]]} -Value ${value} -Force`;
}
async function serviceBack(p, words, look) {
  const s = named(words, 'name|n', 0); if (!s || !/^[\w$.-]+$/.test(s)) return null;
  const r = await look(`Get-Service -Name ${quote(s)} | Select-Object Status, StartType | ConvertTo-Csv -NoTypeInformation`); const m = /"(\w+)","(\w+)"/.exec(String(r.out).split(/\r?\n/).slice(1).join('\n')); if (!m) return null;
  const state = `${m[1] === 'Running' ? 'Start' : 'Stop'}-Service -Name ${quote(s)}`;
  if (p !== 'set-service') return [state];
  const back = [...(named(words, 'startuptype|starttype|st') ? [`Set-Service -Name ${quote(s)} -StartupType ${m[2]}`] : []), ...(named(words, 'status') ? [state] : [])]; return back.length ? back : null;
}
const POWER = { monitor: 'SUB_VIDEO VIDEOIDLE', standby: 'SUB_SLEEP STANDBYIDLE', hibernate: 'SUB_SLEEP HIBERNATEIDLE', disk: 'SUB_DISK DISKIDLE' };
async function powerBack(words, look) {
  const [how, what] = [words[1], words[2]].map((w) => String(w ?? '').toLowerCase());
  if (/^[/-](?:s|setactive)$/.test(how)) { const m = /\b[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\b/i.exec((await look('powercfg /getactivescheme')).out ?? ''); return m ? [`powercfg /setactive ${m[0]}`] : null; }
  const m = /^(monitor|standby|hibernate|disk)-timeout-(ac|dc)$/.exec(what); if (!/^[/-](?:change|x)$/.test(how) || !m) return null;
  const now = [...String((await look(`powercfg /query SCHEME_CURRENT ${POWER[m[1]]}`)).out ?? '').matchAll(/:\s*0x([0-9a-f]{8})\s*$/gim)].slice(-2); // the last two lines: plugged in, on battery (the words before them are in his language)
  return now.length === 2 ? [`powercfg /change ${what} ${Math.round(parseInt(now[m[2] === 'ac' ? 0 : 1][1], 16) / 60)}`] : null;
}
// Nothing stays changed by these (Explorer is started again by Windows itself), so there is nothing to put back.
const PASSES = (p, words) => /^(?:restart-(?:service|netadapter)|clear-dnsclientcache|ipconfig)$/.test(p) || (/^(?:stop-process|kill|spps|taskkill|start-process|saps)$/.test(p) && words.some((w) => /^explorer(?:\.exe)?$/i.test(w)));

// Reads what is there now for the settings code knows (registry values, power, services) and writes the commands that put it back.
// -> { back: [command], stays: [what no command here puts back, in plain words] }
export async function wayBack(command, look) {
  const { commands } = simpleCommands(command, { windows: true }); const back = []; const stays = [];
  for (const c of commands) {
    const { words } = c; const p = program(words[0]); let mine = null;
    if (['set-itemproperty', 'sp', 'new-itemproperty', 'remove-itemproperty', 'rp'].includes(p)) mine = await registryBack(named(words, 'path|literalpath|p', 0), named(words, 'name|n', 1), look);
    else if (p === 'reg' && /^(?:add|delete)$/i.test(words[1]) && words.some((w) => /^\/v$/i.test(w))) mine = await registryBack(words[2], words[words.findIndex((w) => /^\/v$/i.test(w)) + 1], look);
    else if (/^(?:set|start|stop)-service$/.test(p)) mine = await serviceBack(p, words, look);
    else if (p === 'powercfg') mine = await powerBack(words, look);
    if (mine) back.push(...[mine].flat()); else if (!PASSES(p, words)) stays.push(sayOne(c) ?? `what “${clean(p).slice(0, 40)}” did`);
  }
  return { back: back.reverse(), stays };
}
