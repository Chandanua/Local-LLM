// MASTER I 3.6: "looking on Windows is free" (processes, disks, settings, logs, network state). What counts as looking is written down here, completely: a small part of
// PowerShell with a fixed list of commands, each with its own options, joined by | and ;, with sums and comparisons in { }. Everything else is no look. It is not
// tried to recognise what is dangerous: the review of 23 December found one more spelling for that every time. Not in here on purpose:
//   files (look_in_folder and work_on are for those, with their locks), variables, assignments, anything after | that takes names or paths out of the objects it
//   gets, other computers, and web addresses that are neither well known nor in his own words (a name that is looked up tells its owner something).
const MAX = 2000; const DEEP = 10; const PARTS = 8;

class NoLook extends Error { constructor(why, files = false) { super(why); this.files = files; } }
const no = (why, files) => { throw new NoLook(why, files); };
const set = (words) => new Set(words.split(' '));

// ---- the values options take
const PLACES = set('localhost google.com www.google.com dns.google one.one.one.one cloudflare.com www.cloudflare.com github.com microsoft.com www.microsoft.com www.msftconnecttest.com youtube.com www.youtube.com bing.com www.bing.com');
const OWN_NET = /^(?:127\.|10\.|192\.168\.|169\.254\.|172\.(?:1[6-9]|2\d|3[01])\.|(?:1\.1\.1\.1|1\.0\.0\.1|8\.8\.8\.8|8\.8\.4\.4|9\.9\.9\.9)$)/;
const isIp = (h) => /^(?:\d{1,3}\.){3}\d{1,3}$/.test(h) && h.split('.').every((n) => Number(n) < 256);
const saidIt = (host, wish) => new RegExp(`(?<![\\w.-])${host.replace(/[.]/g, '\\.')}(?![\\w-]|\\.\\w)`, 'i').test(wish);
const hostOk = (raw, wish) => { const h = raw.toLowerCase().replace(/\.$/, ''); return /^[a-z0-9.-]{1,120}$/.test(h) && ((isIp(h) && OWN_NET.test(h)) || PLACES.has(h) || saidIt(h, wish)); };

// Reading one of these classes only reads. Not here: classes that look for files, ping, or repair every installed program (Win32_Product).
const CLASSES = set(['win32_operatingsystem win32_computersystem win32_computersystemproduct win32_processor win32_physicalmemory win32_physicalmemoryarray win32_bios win32_baseboard win32_systemenclosure win32_videocontroller win32_desktopmonitor',
  'win32_diskdrive win32_diskpartition win32_logicaldisk win32_volume win32_battery win32_portablebattery win32_fan win32_temperatureprobe win32_networkadapter win32_networkadapterconfiguration win32_printer win32_pnpentity win32_pnpsigneddriver win32_systemdriver',
  'win32_usbcontroller win32_usbhub win32_sounddevice win32_keyboard win32_pointingdevice win32_startupcommand win32_service win32_process win32_timezone win32_localtime win32_utctime win32_useraccount win32_quickfixengineering win32_reliabilityrecords win32_reliabilitystabilitymetrics',
  'win32_pagefileusage win32_onboarddevice cim_processor cim_physicalmemory cim_operatingsystem cim_computersystem cim_logicaldisk cim_diskdrive cim_videocontroller cim_battery batterystatus batteryfullchargedcapacity batterystaticdata batterycyclecount batteryruntime',
  'wmimonitorbrightness wmimonitorid wmimonitorbasicdisplayparams wmimonitorconnectionparams msacpi_thermalzonetemperature msstoragedriver_failurepredictstatus antivirusproduct firewallproduct'].join(' '));
const classOk = (v) => CLASSES.has(v.toLowerCase()) || /^win32_perf(?:formatted|raw)data_\w+$/i.test(v);
const spaceOk = (v) => /^root[\\/](?:cimv2|wmi|securitycenter2|microsoft[\\/]windows[\\/]storage)$/i.test(v);

// Settings that hold no secret. Not here: sign-in, stored connections, environment variables, programs' own keys.
const KEYS = ['hkcu\\software\\microsoft\\windows\\currentversion\\', 'hkcu\\software\\microsoft\\windows\\dwm', 'hkcu\\software\\microsoft\\gamebar', 'hkcu\\control panel\\', 'hklm\\software\\microsoft\\windows\\currentversion\\', 'hklm\\software\\wow6432node\\microsoft\\windows\\currentversion\\',
  'hklm\\system\\currentcontrolset\\control\\power', 'hklm\\system\\currentcontrolset\\control\\session manager\\power', 'hklm\\system\\currentcontrolset\\control\\timezoneinformation', 'hklm\\system\\currentcontrolset\\control\\graphicsdrivers', 'hklm\\hardware\\description\\system'];
const SHUT_KEYS = /\\(?:winlogon|credentials?|credui|authentication|internet settings|lsa|secrets)(?:\\|$)/;
export function keyOk(raw, { deep = false } = {}) {
  const k = String(raw).replace(/^(?:microsoft\.powershell\.core\\)?registry::/i, '').replace(/\//g, '\\').replace(/^hkey_current_user/i, 'hkcu').replace(/^hkey_local_machine/i, 'hklm').replace(/^(hkcu|hklm):/i, '$1').toLowerCase();
  const parts = k.split('\\');
  if (parts.some((p, i) => p === '..' || p === '.' || (/[*?[\]]/.test(p) && (p !== '*' || i < 5)) || (p === '' && i < parts.length - 1)) || SHUT_KEYS.test(k)) return false;
  return (k === 'hklm\\software\\microsoft\\windows nt\\currentversion' || KEYS.some((p) => k.startsWith(p) || `${k}\\` === p)) && (!deep || parts.filter(Boolean).length >= 6);
}

// ---- commands: 'Option:kind' or 'Flag', and the kinds of the values without an option. kinds: free = a text or a value worked out by a look, text, num, date, class, ns, key, host, props, hash
const COMMANDS = {
  'get-process': ['Name:free Id:free IncludeUserName FileVersionInfo', 'free'], 'get-service': ['Name:free DisplayName:text DependentServices RequiredServices Include:text Exclude:text', 'free'],
  'get-ciminstance': ['ClassName:class Namespace:ns Filter:text Property:text', 'class'], 'get-wmiobject': ['Class:class Namespace:ns Filter:text Property:text', 'class text'],
  'get-computerinfo': ['Property:text', 'text'], 'get-date': ['Format:text UFormat:text', ''], 'get-timezone': ['ListAvailable', ''], 'get-culture': ['', ''], 'get-uiculture': ['', ''], 'get-host': ['', ''], 'get-winuserlanguagelist': ['', ''], 'get-winsystemlocale': ['', ''], 'get-winhomelocation': ['', ''],
  'get-hotfix': ['Id:text Description:text', 'text'], 'get-counter': ['Counter:text ListSet:text SampleInterval:num MaxSamples:num', 'text'],
  'get-winevent': ['LogName:text ListLog:text ListProvider:text ProviderName:text MaxEvents:num FilterHashtable:hash Oldest', 'text'], 'get-eventlog': ['LogName:text Newest:num EntryType:text Source:text After:date Before:date InstanceId:num Message:text List', 'text num'],
  'get-scheduledtask': ['TaskName:text TaskPath:text', 'text text'], 'get-scheduledtaskinfo': ['TaskName:text TaskPath:text', 'text text'], 'get-startapps': ['Name:text', 'text'], 'get-appxpackage': ['Name:text Publisher:text', 'text text'], 'get-command': ['Name:text CommandType:text All', 'text'], 'get-executionpolicy': ['List Scope:text', 'text'],
  'get-psdrive': ['Name:text PSProvider:text', 'text'], 'get-volume': ['DriveLetter:text FileSystemLabel:text', 'text'], 'get-disk': ['Number:num FriendlyName:text', 'num'], 'get-physicaldisk': ['FriendlyName:text', 'text'], 'get-partition': ['DiskNumber:num PartitionNumber:num DriveLetter:text', ''],
  'get-pnpdevice': ['Class:text FriendlyName:text InstanceId:text Status:text PresentOnly', 'text'], 'get-printer': ['Name:text', 'text'], 'get-printjob': ['PrinterName:text', 'text'],
  'get-netadapter': ['Name:text InterfaceIndex:num InterfaceDescription:text Physical', 'text'], 'get-netadapterstatistics': ['Name:text', 'text'], 'get-netipaddress': ['AddressFamily:text InterfaceAlias:text InterfaceIndex:num PrefixOrigin:text AddressState:text', ''], 'get-netipconfiguration': ['InterfaceAlias:text InterfaceIndex:num Detailed All', 'text'],
  'get-netipinterface': ['InterfaceAlias:text AddressFamily:text ConnectionState:text', ''], 'get-netroute': ['DestinationPrefix:text AddressFamily:text InterfaceAlias:text', ''], 'get-nettcpconnection': ['State:text LocalPort:free RemotePort:free OwningProcess:free LocalAddress:text', ''], 'get-netudpendpoint': ['LocalPort:free OwningProcess:free', ''],
  'get-netconnectionprofile': ['Name:text InterfaceAlias:text', ''], 'get-dnsclientserveraddress': ['InterfaceAlias:text AddressFamily:text', ''], 'get-netfirewallprofile': ['Name:text', 'text'], 'get-netfirewallrule': ['DisplayName:text Name:text Enabled:text Direction:text Action:text', ''], 'get-smbshare': ['Name:text', 'text'],
  'get-mpcomputerstatus': ['', ''], 'get-mpthreatdetection': ['', ''], 'get-localuser': ['Name:text', 'text'],
  'get-itemproperty': ['Path:key LiteralPath:key Name:text', 'key text'], 'get-itempropertyvalue': ['Path:key LiteralPath:key Name:text', 'key text'], 'get-item': ['Path:key LiteralPath:key', 'key'], 'get-childitem': ['Path:key LiteralPath:key Name', 'key'], 'test-path': ['Path:key LiteralPath:key', 'key'],
  'write-output': ['', 'label label label label'], 'write-host': ['', 'label label label label'],
  'test-connection': ['ComputerName:host TargetName:host Count:num Quiet', 'host', 'net'], 'test-netconnection': ['ComputerName:host Port:num InformationLevel:text TraceRoute CommonTCPPort:text', 'host', 'net'], 'resolve-dnsname': ['Name:host Type:text', 'host text', 'net'],
};
// behind a |: they only sort, choose, count or show what comes in
const SHAPES = {
  'select-object': ['Property:props First:num Last:num Skip:num Index:num ExpandProperty:text ExcludeProperty:text Unique', 'props'], 'sort-object': ['Property:props Descending Desc Unique', 'props'], 'group-object': ['Property:props NoElement', 'props'], 'measure-object': ['Property:props Sum Average Maximum Minimum Line Word Character', 'props'],
  'format-table': ['Property:props GroupBy:text AutoSize Auto Wrap HideTableHeaders', 'props'], 'format-list': ['Property:props', 'props'], 'format-wide': ['Property:text AutoSize Column:num', 'text'], 'convertto-json': ['Depth:num Compress', ''], 'convertto-csv': ['NoTypeInformation Delimiter:text', ''], 'out-string': ['Width:num Stream', ''],
};
const ALIAS = { ps: 'get-process', gps: 'get-process', gsv: 'get-service', gcim: 'get-ciminstance', gwmi: 'get-wmiobject', gp: 'get-itemproperty', gi: 'get-item', gci: 'get-childitem', echo: 'write-output', write: 'write-output', gcm: 'get-command', tnc: 'test-netconnection', gin: 'get-computerinfo',
  select: 'select-object', sort: 'sort-object', group: 'group-object', measure: 'measure-object', ft: 'format-table', fl: 'format-list', fw: 'format-wide', where: 'where-object', '?': 'where-object', foreach: 'foreach-object', '%': 'foreach-object', sls: 'select-string' };
const COMMON = { erroraction: 'quiet', ea: 'quiet', warningaction: 'quiet', wa: 'quiet' };
const FILES = set('get-content gc cat type more dir ls get-childitem gci get-item gi get-itemproperty test-path select-string import-csv import-clixml get-filehash get-acl find tree cd set-location sl pushd copy-item move-item remove-item');

// ---- programs of Windows itself: (their words, { host }) -> true when they only look
const options = (args, flags, valued = {}) => { for (let k = 0; k < args.length; k += 1) { const v = Object.keys(valued).find((o) => o === args[k].toLowerCase()); if (v) { k += 1; if (!valued[v].test(args[k] ?? '')) return false; } else if (!flags.test(args[k])) return false; } return true; };
const FORM = /^(?:csv|list|table)$/i; const NAME = /^[\w .*$()+-]{1,80}$/; const NEVER = /^(?!)/;
const PROGRAMS = {
  tasklist: (a) => options(a, /^\/(?:v|svc|nh|apps)$/i, { '/fo': FORM, '/fi': /^[\w .*:=-]{1,80}$/ }), systeminfo: (a) => options(a, /^\/nh$/i, { '/fo': FORM }), driverquery: (a) => options(a, /^\/(?:v|nh|si)$/i, { '/fo': FORM }), getmac: (a) => options(a, /^\/(?:v|nh)$/i, { '/fo': FORM }),
  schtasks: (a) => /^\/query$/i.test(a[0]) && options(a.slice(1), /^\/(?:v|nh)$/i, { '/fo': FORM, '/tn': /^(?!\\\\)[\w .\\()-]{1,120}$/ }), 'sc.exe': (a) => /^(?:query|queryex|qc|qdescription|qfailure)$/i.test(a[0]) && a.length <= 6 && a.slice(1).every((x) => /^[\w.$=-]+$/.test(x)),
  reg: (a) => /^query$/i.test(a[0]) && keyOk(a[1], { deep: a.some((x) => /^\/s$/i.test(x)) }) && options(a.slice(2), /^\/(?:s|ve|reg:(?:32|64))$/i, { '/v': NAME }), ipconfig: (a) => a.length === 0 || (a.length === 1 && /^\/all$/i.test(a[0])),
  netstat: (a) => options(a, /^-[abefnoqrst]+$/i, { '-p': /^(?:tcp|udp|ip|icmp)(?:v6)?$/i }), arp: (a) => a.length === 1 && /^-a$/i.test(a[0]), route: (a) => /^print$/i.test(a[0]) && options(a.slice(1), /^-[46]$/), hostname: (a) => a.length === 0,
  netsh: (a) => /^(?:wlan show (?:interfaces?|networks?(?: mode=b?ssid)?|drivers|profiles|settings)|interface show interface|interface ip(?:v4)? show (?:config|addresses|dnsservers)|advfirewall show (?:allprofiles|currentprofile)(?: state)?)$/i.test(a.join(' ')),
  powercfg: (a) => /^[/-](?:l|list|q|query|a|availablesleepstates|getactivescheme|lastwake|waketimers|requests|devicequery)$/i.test(a[0]) && a.length <= 3 && a.slice(1).every((x) => /^[\w-]+$/.test(x)), fsutil: (a) => /^volume diskfree [a-z]:\\?$/i.test(a.join(' ')),
  whoami: (a) => options(a, /^\/(?:user|groups|priv|all|upn|nh)$/i, { '/fo': FORM }), 'where.exe': (a) => a.length === 1 && /^[\w.+-]+$/.test(a[0]), winget: (a) => /^list$/i.test(a[0]) && options(a.slice(1), /^(?:--upgrade-available|--exact|-e)$/i, { '--name': NAME, '--id': /^[\w.+-]+$/ }),
  pnputil: (a) => /^\/enum-(?:devices|drivers|interfaces)$/i.test(a[0]) && options(a.slice(1), /^\/(?:connected|disconnected|problem|ids)$/i, { '/class': NAME }), wmic: (a) => /^(?:cpu|os|bios|diskdrive|logicaldisk|memorychip|baseboard|csproduct|computersystem|startup|qfe)$/i.test(a[0]) && /^get$/i.test(a[1] ?? '') && a.length <= 8 && a.slice(2).every((x) => /^[\w,]+$/.test(x)),
  ping: (a, { host }) => a.length > 0 && options(a.slice(0, -1), /^-[46a]$/, { '-n': /^\d{1,2}$/, '-w': /^\d{1,5}$/ }) ? host(a.at(-1)) : a.length > 1 && options(a.slice(1), /^-[46a]$/, { '-n': /^\d{1,2}$/, '-w': /^\d{1,5}$/ }) && host(a[0]),
  tracert: (a, { host }) => a.length > 0 && options(a.slice(0, -1), /^-[d46]$/, { '-h': /^\d{1,2}$/, '-w': /^\d{1,5}$/ }) && host(a.at(-1)), nslookup: (a, { host }) => a.length === 1 && host(a[0]),
};
const NET = set('ping tracert nslookup');

const METHODS = set('tostring adddays addhours addminutes addmonths addyears trim tolower toupper substring split padleft padright');
const OPERATOR = /^-(?:[ci]?(?:eq|ne|gt|ge|lt|le|like|notlike|match|notmatch|contains|notcontains|in|notin|replace|split)|join|and|or|xor|f)(?![\w-])/i;
const COLUMN = /^(?:name|n|label|l|expression|e|formatstring|format|f|alignment|align|a|width|w|ascending|descending)$/i;
const EVENTS = /^(?:logname|providername|id|level|starttime|endtime|keywords|userid)$/i;

class Reader {
  constructor(text, wish) { this.t = text; this.i = 0; this.deep = 0; this.wish = wish; this.reaches = false; }

  rest() { return this.t.slice(this.i); }
  space(lines = false) { while (this.i < this.t.length && (lines ? /\s/ : /[ \t]/).test(this.t[this.i])) this.i += 1; }
  take(re) { const m = re.exec(this.t.slice(this.i, this.i + 400)); if (m) this.i += m[0].length; return m; }
  need(sign, what = sign) { if (!this.t.startsWith(sign, this.i)) no(`${what} was expected at “${this.rest().slice(0, 20) || 'the end'}”`); this.i += sign.length; }
  // the end of one command: | ; ) } a new line or the end of the text
  ended() { this.space(); return this.i >= this.t.length || /[|;)}\r\n]/.test(this.t[this.i]); }
  inside(work) { this.deep += 1; if (this.deep > DEEP) no('this is too deep'); const r = work(); this.deep -= 1; return r; }

  script(most = PARTS) {
    let n = 0;
    for (;;) {
      while (/[\s;]/.test(this.t[this.i] ?? '')) this.i += 1;
      if (this.i >= this.t.length || this.t[this.i] === '}') break;
      this.line(); n += 1; if (n > most) no('these are too many commands at once');
      this.space(); if (this.i < this.t.length && !/[;}\r\n]/.test(this.t[this.i])) no(`“${this.rest().slice(0, 20)}” is not understood here`);
    }
    if (!n) no('there is no command');
  }
  // one line: a command or a value, and what it goes through behind |
  line() {
    let kind = /[A-Za-z]/.test(this.t[this.i] ?? '') ? this.command() : (this.value(), 'objects');
    for (;;) { this.quiet(); this.space(); if (this.t[this.i] !== '|') return; if (this.t[this.i + 1] === '|') no('|| is not used here'); this.i += 1; this.space(true); kind = this.shape(kind); }
  }
  quiet() { this.space(); this.take(/^2>(?:\s?\$null(?!\w)|&1(?!\d))/i); }

  name() { const m = this.take(/^[A-Za-z][A-Za-z.-]*(?![\w.\\/:(=[-])|^[%?](?=[\s{])/); if (!m) no(`“${this.rest().slice(0, 25)}” is no command of the list`); const own = m[0].toLowerCase(); return ALIAS[own] ?? own; }
  command() {
    const name = this.name();
    if (Object.hasOwn(PROGRAMS, name)) { if (NET.has(name)) this.reaches = true; const words = this.words(); if (!PROGRAMS[name](words, { host: (h) => this.host(h) })) no(`${name} with these words does more than look, or reaches somewhere else`); return 'text'; }
    const known = Object.hasOwn(COMMANDS, name) ? COMMANDS[name] : null;
    if (!known) no(FILES.has(name) ? 'files are not looked at with a command' : `${name} is not in the list of looking commands`, FILES.has(name));
    if (known[2] === 'net') this.reaches = true;
    this.options(known); return 'objects';
  }
  // what a program gets: plain words and texts in quotes
  words() {
    const all = [];
    while (!this.ended()) {
      if (/^2>/.test(this.rest())) break;
      let word = ''; let got = false;
      while (this.i < this.t.length && !/[\s|;)}]/.test(this.t[this.i])) { got = true; if (/['"]/.test(this.t[this.i])) word += this.text(); else { const m = this.take(/^[\w.:=*?\\/+,%-]+/); if (!m) no(`“${this.rest().slice(0, 12)}” is not used here`); word += m[0]; } }
      if (got) all.push(word); if (all.length > 20) no('these are too many words');
    }
    return all;
  }
  host(h) { if (!hostOk(h, this.wish)) no(`“${h.slice(0, 40)}” is neither well known nor in his own words, so it is not asked for`); return true; }

  options([list, places]) {
    const own = Object.fromEntries(list.split(' ').filter(Boolean).map((o) => { const [n, kind = 'flag'] = o.split(':'); return [n.toLowerCase(), kind]; })); const plain = places.split(' ').filter(Boolean); let at = 0;
    while (!this.ended()) {
      if (/^2>/.test(this.rest())) return;
      const o = this.take(/^-([A-Za-z]+)(?=[\s|;)}]|$)/);
      if (o) { const kind = own[o[1].toLowerCase()] ?? COMMON[o[1].toLowerCase()]; if (!kind) no(`the option -${o[1]} is not used for looking`); if (kind !== 'flag') { this.space(); this.list(kind); } } else { if (at >= plain.length) no(`“${this.rest().slice(0, 25)}” is not understood here`); this.list(plain[at]); at += 1; }
    }
  }
  // one value or several with commas between them
  list(kind) { for (;;) { this.one(kind); this.space(); if (this.t[this.i] !== ',') return; this.i += 1; this.space(true); } }
  one(kind) {
    const c = this.t[this.i] ?? '';
    if (kind === 'hash') { this.table(EVENTS); return; }
    if (kind === 'props' && c === '@') { this.table(COLUMN); return; }
    if (kind === 'props' && c === '{') { this.block(1); return; }
    if ((kind === 'free' || kind === 'num' || kind === 'date' || kind === 'label') && /[($]/.test(c)) { this.operand(); return; }
    const word = /['"]/.test(c) ? this.text() : this.take(/^(?!-[A-Za-z])[\w*?:.\\+%-][\w*?:.\\/+%-]*(?=[\s,|;)}]|$)/)?.[0]; // -ComputerName:x is an option too
    if (word === undefined) no(`“${this.rest().slice(0, 25)}” is not understood here`);
    if (/^\s*(?:\\\\|\/\/)/.test(word)) no('other computers are not looked at');
    if (kind === 'num' && !/^-?\d+$/.test(word)) no(`“${word.slice(0, 20)}” is no number`);
    if (kind === 'quiet' && !/^(?:silentlycontinue|ignore|continue|stop|0)$/i.test(word)) no(`“${word.slice(0, 20)}” is not known here`);
    if (kind === 'class' && !classOk(word)) no(`the class ${word.slice(0, 40)} is not in the list`);
    if (kind === 'ns' && !spaceOk(word)) no(`the namespace ${word.slice(0, 40)} is not in the list`);
    if (kind === 'key' && !keyOk(word)) { const files = !/^(?:registry::|hk)/i.test(word); no(files ? 'files are not looked at with a command' : 'this part of the Windows settings is not looked at', files); }
    if (kind === 'host') this.host(word);
  }

  // behind |
  shape(kind) {
    if (this.t[this.i] === undefined) no('behind | something is missing');
    const name = this.name();
    if (name === 'where-object') { this.space(); if (!this.take(/^-FilterScript(?=\s)/i)) this.take(/^-Property(?=\s)/i); this.space(); if (this.t[this.i] === '{') this.block(1); else this.where(); return kind; }
    if (name === 'foreach-object') { this.space(); this.take(/^-Process(?=\s)/i); this.space(); if (this.t[this.i] !== '{') no('ForEach-Object is used with { } here'); this.block(3); return 'objects'; }
    // text only: from an object they would take a file name and open it
    if (name === 'findstr' || name === 'select-string') {
      if (kind !== 'text') no('Select-String and findstr are used on the text of a program or behind Out-String');
      if (name === 'findstr') { const w = this.words(); const plain = w.filter((x) => !x.startsWith('/')); const given = w.filter((x) => /^\/c:./i.test(x)).length; if (!w.every((x) => !x.startsWith('/') || /^\/(?:[invrxbel]|c:.+)$/i.test(x)) || plain.length + (given ? 1 : 0) !== 1) no('findstr is used with one text here'); } else this.options(['Pattern:text SimpleMatch CaseSensitive NotMatch AllMatches Context:num Quiet', 'text']);
      return 'text';
    }
    const known = Object.hasOwn(SHAPES, name) ? SHAPES[name] : null;
    if (!known) no(`${name} is not used behind |`, FILES.has(name));
    this.options(known); return name === 'out-string' ? 'text' : 'objects';
  }
  // Where-Object Status -eq Running
  where() {
    this.one('text'); this.space(); if (this.ended()) return;
    if (!this.take(OPERATOR)) no(`“${this.rest().slice(0, 25)}” is not understood here`);
    this.space(); if (/[($]/.test(this.t[this.i] ?? '')) this.operand(); else this.list('text');
  }
  block(most) { this.inside(() => { this.need('{'); this.script(most); this.space(true); this.need('}'); }); }
  // @{Name='GB'; Expression={ … }} and @{LogName='System'; Level=2}
  table(keys) {
    this.inside(() => {
      this.need('@{');
      for (let n = 0; ; n += 1) {
        while (/[\s;]/.test(this.t[this.i] ?? '')) this.i += 1;
        if (this.t[this.i] === '}') { this.i += 1; return; }
        const k = this.take(/^(['"]?)([A-Za-z]+)\1/); if (!k || !keys.test(k[2]) || n > 8) no(`“${this.rest().slice(0, 20)}” is not understood here`);
        this.space(); this.need('='); this.space(true); if (this.t[this.i] === '{') { if (keys !== COLUMN) no('a { } is not used here'); this.block(1); } else this.value();
        this.space(); if (!/[;}\r\n]/.test(this.t[this.i] ?? '')) no(`“${this.rest().slice(0, 20)}” is not understood here`);
      }
    });
  }

  // ---- values: numbers, texts, $_, (a look), and what is worked out from them
  value() {
    this.operand();
    for (;;) { this.space(); if (this.take(OPERATOR) || this.take(/^[+*/%,](?!=)/) || this.take(/^-(?![A-Za-z=-])/)) { this.space(true); this.operand(); } else return; }
  }
  operand() {
    this.inside(() => {
      if (this.take(/^(?:-not(?![\w-])|!)/i)) { this.space(); this.operand(); return; }
      this.take(/^-(?=[\d($])/); const c = this.t[this.i] ?? '';
      if (/\d/.test(c)) { if (!this.take(/^\d+(?:\.\d+)?(?:[kmgtp]b)?(?![\w.])/i)) no(`“${this.rest().slice(0, 15)}” is no number`); return; }
      if (/['"]/.test(c)) { this.text(); this.parts(); return; }
      if (c === '(' || (c === '@' && this.t[this.i + 1] === '(')) { this.i += c === '@' ? 2 : 1; this.space(true); this.line(); this.space(true); this.need(')'); this.parts(); return; }
      if (c === '[') {
        if (this.take(/^\[math\]::(?:Round|Floor|Ceiling|Truncate|Abs|Max|Min)\(/i) || this.take(/^\[timespan\]::From(?:Seconds|Milliseconds|Minutes|Hours|Days)\(/i)) { this.space(true); this.value(); this.space(true); this.need(')'); this.parts(); return; }
        if (this.take(/^\[datetime\]::(?:Now|Today|UtcNow)(?!\w)/i)) { this.parts(); return; }
        if (this.take(/^\[(?:int|long|double|decimal|string|int64|int32|uint64|datetime|timespan)\]/i)) { this.space(); this.operand(); return; }
      }
      if (this.take(/^\$(?:_|psitem|true|false|null|psversiontable|env:(?:computername|username|processor_architecture|number_of_processors|os))(?![\w:])/i)) { this.parts(); return; }
      no(`“${this.rest().slice(0, 25)}” is not used for looking`);
    });
  }
  // .Name  .ToString('0.0')  [0]
  parts() {
    for (;;) {
      if (this.take(/^\[-?\d{1,4}\]/)) continue;
      const m = this.take(/^\.([A-Za-z_]\w*)/); if (!m) return;
      if (this.t[this.i] !== '(') continue;
      if (!METHODS.has(m[1].toLowerCase())) no(`.${m[1]}( ) is not used for looking`);
      this.i += 1; this.space(true); if (this.t[this.i] !== ')') this.value(); this.space(true); this.need(')');
    }
  }
  // in quotes, with nothing in it that PowerShell would work out
  text() {
    const m = this.t[this.i] === "'" ? /^'((?:[^']|'')*)'/.exec(this.rest()) : /^"((?:[^"]|"")*)"/.exec(this.rest());
    if (!m) no('a quotation mark is not closed');
    if (this.t[this.i] === '"' && m[1].includes('$')) no('a $ in a text is not used here');
    this.i += m[0].length; return m[1].replace(/''|""/g, (q) => q[0]);
  }
}

// wish: his own words for this job (web addresses in there may be asked for). -> { ok, reaches: it asks the network, why, files: it was about files }
export function readLook(command, { wish = '' } = {}) {
  const text = typeof command === 'string' ? command.trim() : '';
  const r = new Reader(text, String(wish ?? ''));
  try {
    if (!text) no('there is no command'); if (text.length > MAX) no('this command is too long');
    // quotes and dashes of other kinds, line ends of other kinds and hidden signs mean something to PowerShell that nobody sees
    if (/[`#&<\u007f]|>(?!\$null|\s\$null|&1)/i.test(text) || /[^\x20-\x7e\t\r\n\p{L}\p{M}\p{N}]/u.test(text) || /[^\x00-\x7f]/.test(text.replace(/'[^']*'|"[^"]*"/g, ''))) { if (!/^[^<`#]*2>&1[^<`#&]*$/.test(text)) no('there is a sign in it that is not used for looking'); } // eslint-disable-line no-control-regex
    r.script(); if (r.i < text.length) no(`“${r.rest().slice(0, 20)}” is not understood here`);
    return { ok: true, reaches: r.reaches };
  } catch (err) { if (!(err instanceof NoLook)) throw err; return { ok: false, reaches: r.reaches, why: err.message, files: err.files }; }
}
