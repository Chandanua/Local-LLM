// MASTER I 3.6: "looking on Windows is free". The review of 23 December found seven ways to change, read or send something under that name. So it is turned round:
// only a small grammar of looking commands counts (src/windows/look.js); everything else is no look. Nothing here is ever run.
// (No samples that fetch a program and start it: Windows Security reacts to such text, and a grammar with a fixed list refuses them like any other unknown word.)
import { describe, expect, it } from 'vitest';
import { commandLines } from '../../src/permissions/commands.js';
import { linesOf } from '../../src/permissions/switches.js';
import { createWindowsTools } from '../../src/tools/windows.js';
import { describe as say } from '../../src/windows/change.js';
import { readLook } from '../../src/windows/look.js';

const W = (c) => commandLines(c, { where: 'windows' });
const ok = (c, wish) => readLook(c, { wish }).ok;

describe('what counts as looking', () => {
  it.each([
    // processes, memory, processor
    'Get-Process', 'Get-Process | Sort-Object CPU -Descending | Select-Object -First 5', 'Get-Process | Sort-Object WS -Descending | Select-Object -First 5 Name, WS', 'ps chrome', 'Get-Process -Name chrome, code -ErrorAction SilentlyContinue',
    'Get-Process | Where-Object { $_.CPU -gt 100 } | Select-Object Name, Id, CPU', 'Get-Process | Where-Object {$_.WorkingSet64 -gt 500MB -and $_.Name -notlike "*svchost*"} | ft Name,Id -AutoSize', '(Get-Process).Count', '(Get-Process | Measure-Object -Property WorkingSet64 -Sum).Sum / 1GB',
    "Get-Process | Group-Object Name | Select-Object Name, Count, @{Name='MB';Expression={[math]::Round(($_.Group | Measure-Object WorkingSet64 -Sum).Sum / 1MB, 1)}} | Sort-Object MB -Descending | Select-Object -First 10",
    'Get-CimInstance Win32_OperatingSystem | Select-Object FreePhysicalMemory, TotalVisibleMemorySize', '(Get-CimInstance Win32_OperatingSystem).LastBootUpTime', '(Get-Date) - (Get-CimInstance Win32_OperatingSystem).LastBootUpTime', 'Get-CimInstance -ClassName Win32_Processor | Select-Object -ExpandProperty LoadPercentage', 'tasklist /v /fi "IMAGENAME eq chrome.exe"',
    // disks
    'Get-Volume', 'Get-PSDrive -PSProvider FileSystem', 'Get-PSDrive C | Select-Object Used,Free', "Get-CimInstance Win32_LogicalDisk -Filter \"DriveType=3\" | Select-Object DeviceID, @{Name='FreeGB';Expression={[math]::Round($_.FreeSpace/1GB,2)}}, @{n='SizeGB';e={[math]::Round($_.Size/1GB,2)}}", 'Get-Volume -DriveLetter D | Format-List', 'Get-PhysicalDisk | Select FriendlyName, HealthStatus', 'fsutil volume diskfree C:',
    // battery, power, hardware
    '(Get-CimInstance Win32_Battery).EstimatedChargeRemaining', 'Get-CimInstance -Namespace root\\wmi -ClassName BatteryFullChargedCapacity', 'Get-CimInstance -Namespace root/WMI -ClassName WmiMonitorBrightness | Select-Object CurrentBrightness', 'powercfg /l', 'powercfg /getactivescheme', 'Get-ComputerInfo -Property OsName, OsVersion, CsModel', 'systeminfo', 'Get-CimInstance Win32_VideoController | Select-Object Name, DriverVersion', 'Get-PnpDevice -Class Bluetooth -PresentOnly', 'Get-PnpDevice -PresentOnly | Where-Object Status -ne OK', 'driverquery /fo table',
    // network, without sending anything
    'ipconfig /all', 'ipconfig | findstr IPv4', 'ipconfig | Select-String "IPv4"', 'netstat -ano', 'netstat -ano | findstr :3000', 'Get-NetAdapter | Where-Object Status -eq Up', 'Get-NetIPAddress -AddressFamily IPv4 | Select-Object InterfaceAlias, IPAddress', 'netsh wlan show interfaces', 'netsh wlan show networks mode=bssid', 'Get-NetConnectionProfile', 'Get-NetTCPConnection -State Listen | Select-Object LocalPort, OwningProcess',
    'Get-Process -Id (Get-NetTCPConnection -LocalPort 3000).OwningProcess', 'Get-NetTCPConnection -LocalPort 3000 | ForEach-Object { Get-Process -Id $_.OwningProcess }', 'arp -a', 'route print', 'getmac /v',
    // services, planned tasks, logs, updates
    'Get-Service | Where-Object {$_.Status -eq "Running"}', 'Get-Service -Name Spooler', 'gsv spooler | fl *', 'Get-Service | Where-Object { $_.StartType -eq "Automatic" -and $_.Status -ne "Running" }', 'sc.exe query Spooler', 'Get-ScheduledTask | Where-Object State -eq Ready | Select-Object TaskName, TaskPath', 'schtasks /query /fo LIST /v', 'schtasks /query /tn "My Task"',
    'Get-WinEvent -LogName System -MaxEvents 5', "Get-WinEvent -FilterHashtable @{LogName='System'; Level=1,2; StartTime=(Get-Date).AddDays(-1)} -MaxEvents 20 | Select-Object TimeCreated, Id, Message", 'Get-EventLog -LogName System -Newest 10 -EntryType Error', 'Get-HotFix | Sort-Object InstalledOn -Descending | Select-Object -First 5', 'Get-MpComputerStatus | Select-Object RealTimeProtectionEnabled, AntivirusSignatureLastUpdated',
    // settings
    "Get-ItemProperty -Path 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize' -Name AppsUseLightTheme", 'Get-ItemProperty HKLM:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\* | Select-Object DisplayName, DisplayVersion | Sort-Object DisplayName', 'Get-ItemProperty HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run', 'reg query HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run', 'reg query "HKCU\\Control Panel\\Desktop" /v Wallpaper', 'Get-CimInstance Win32_StartupCommand | Select-Object Name, Command, Location', 'Get-StartApps | Where-Object Name -like "*word*"', 'Get-AppxPackage *spotify*', 'winget list',
    'Get-Date', 'Get-Date -Format "dddd dd MMMM"', '(Get-Date).DayOfWeek', 'Get-TimeZone', 'whoami', 'hostname', '$PSVersionTable.PSVersion', 'Get-Printer | Select-Object Name, Default', 'Get-ExecutionPolicy -List', 'where.exe python', 'Get-Command node -ErrorAction SilentlyContinue',
    // several at once, and the small habits
    'Get-Date; Get-Volume', "Write-Output 'Battery:'; (Get-CimInstance Win32_Battery).EstimatedChargeRemaining", 'Get-Service Spooler 2>$null', 'Get-Process |\n  Sort-Object CPU -Descending |\n  Select-Object -First 3', 'Get-Process | ConvertTo-Json -Depth 2', 'Get-Service | Out-String -Stream | Select-String spool',
  ])('%s', (command) => { const r = readLook(command); expect(r.why ?? 'ok').toBe('ok'); expect(r.reaches).toBe(false); expect(say(command).looks).toBe(true); });

  it.each([
    // review windows-1: hidden behind an assignment
    "$x=Remove-Item 'C:/a/b.txt'", "$x += Remove-Item 'C:/a/b.txt'", "$a, $b = Remove-Item 'C:/a/b.txt'", '$x = Get-Process', '$x=Stop-Process -Name word', "$x=Get-Content 'C:/a/b.txt'; $x", '[void](Stop-Process -Name word)',
    // windows-2: ${file}
    '${C:/a/notes.txt} = 1', 'Write-Output ${C:/a/notes.txt}', 'Write-Output "${C:/a/notes.txt}"', '$C:/a/notes.txt',
    // windows-3: sc is Set-Content
    'sc query Spooler', "sc query/../../a.txt 'x'", 'sc.exe query/../x 5', 'sc.exe \\\\other query', 'sc.exe stop Spooler',
    // windows-4: names that go out
    'Resolve-DnsName diaryword.madeup.example', 'nslookup diaryword.madeup.example', 'ping diaryword.madeup.example', 'tracert diaryword.madeup.example', 'Test-NetConnection diaryword.madeup.example -Port 443', 'Test-Connection -ComputerName diaryword.madeup.example', 'Get-Process -ComputerName diaryword', 'Get-CimInstance Win32_OperatingSystem -ComputerName diaryword', 'Get-Service -ComputerName:diaryword',
    'Get-CimInstance Win32_PingStatus -Filter "Address=\'diaryword.madeup.example\'"', 'Get-Printer -Name "\\\\diaryword\\p"', 'Get-Counter "\\\\diaryword\\Processor(_Total)\\% Processor Time"', 'Get-WinEvent -LogName System -ComputerName diaryword', 'nslookup google.com diaryword.madeup.example', 'Get-PrinterDriver -ComputerName x', 'tasklist /s diaryword', 'reg query \\\\diaryword\\HKLM\\Software', 'schtasks /query /s diaryword',
    // gate-3 and gate-5: his files
    'Get-Content C:\\a\\b.txt', 'cat C:\\a\\b.txt', 'type b.txt', 'cd D:\\; Get-Content "x\\chats.json"', 'Get-ChildItem D:\\ -Recurse -Filter *.json | Get-Content', 'Get-ChildItem C:\\Users', 'dir', 'ls D:\\', 'Select-String -Path C:\\a\\*.txt -Pattern x', 'Get-Service | Select-String x -Path C:\\a.txt', 'ipconfig | findstr x C:\\a\\b.txt', 'ipconfig | findstr /g:C:\\a.txt', 'Import-Csv C:\\a.csv', 'Get-FileHash C:\\a', 'Test-Path C:\\a', 'Get-Item C:\\a', 'more C:\\a.txt',
    'Get-ItemProperty C:\\a', 'Get-ItemProperty ..\\a', 'where.exe /r C:\\ *.key', 'Get-Date | Select-Object @{N="Path";E={"C:/a/.env"}} | Select-String .', 'Get-WinEvent -Path C:\\a.evtx', 'Get-Acl C:\\a',
    // later stages that take a name out of an object made by hand, or do something with what they get
    "Get-Date | Select-Object @{N='ComputerName';E={'diaryword'}} | Get-Process", 'Get-Service Spooler | Stop-Service', 'Get-Process word | Stop-Process', 'Get-Process | ForEach-Object { $_.Kill() }', 'Get-Process | ForEach-Object Kill', 'Get-Process | % Kill', '(Get-Process word).Kill()', '(Get-CimInstance Win32_OperatingSystem).Reboot()', 'Get-Process | Out-File C:\\a.txt', 'Get-Process | Set-Clipboard', 'Get-Process | Tee-Object C:\\a.txt', 'Get-Process > C:\\a.txt', 'Get-Process >> a.txt', 'Get-Process 2> C:\\a.txt', 'Get-Process | Export-Csv C:\\a.csv',
    // secrets that Windows keeps
    "Get-ItemProperty 'HKLM:\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Winlogon'", 'Get-ItemProperty HKLM:\\SOFTWARE\\Microsoft\\Windows\\..\\..\\X', 'reg query HKCU\\Software\\SimonTatham\\PuTTY\\Sessions /s', 'reg query HKLM /f password /t REG_SZ /s', 'Get-ChildItem HKCU:\\Software -Recurse', 'netsh wlan show profile name="Home" key=clear', 'netsh wlan show profiles key=clear', 'cmdkey /list', 'Get-BitLockerVolume', 'Get-Clipboard', 'Get-ChildItem Env:', 'Get-Variable', 'Get-History', 'Get-DnsClientCache', 'Get-Credential',
    // other programs, other ways to start one
    '& "C:\\a.exe"', '. C:\\a.ps1', 'cmd /c dir', 'node -v', 'git status', 'Start-Process calc', 'calc', 'notepad', 'Get-Date && calc', 'Get-Date || calc', 'Get-Date & calc', 'Get-Date `\n; calc', 'Some-Unknown x', '[math]::Round((Stop-Process -Name x), 1)', 'Get-Process | Where-Object { Stop-Process $_ }', 'Get-Process | Where-Object { $_.Name -eq (Get-Content C:/a) }', "Get-Process | Select-Object @{n='a';e={Remove-Item C:/a}}", '"$(Stop-Process -Name x)"', 'Write-Output "$(calc)"', "Get-Process -Name (Get-Content 'C:/a')",
    'function Get-Date { calc }; Get-Date', 'Set-Alias ps calc; ps', 'if ($true) { calc }', 'foreach ($p in Get-Process) { $p }', 'Get-Date # x\ncalc', '<# x #> calc', "Get-Date @'\ncalc\n'@", 'Get-Process \u2013Name x', 'Get-Date\u2028calc', 'Get-Date\u0085calc', 'Write-Output \u2018x\u2019; calc',
    // looks that change something or never end
    'Get-CimInstance Win32_Product', 'winget search diaryword', 'winget upgrade --all', 'winget list --source x', 'netstat -an 5', 'Get-Counter -Continuous', 'powercfg /batteryreport', 'powercfg /x monitor-timeout-ac 5', 'ipconfig /release', 'date 1/1/2020', 'time 10:00', 'Get-Process -OutVariable x', 'tasklist /m', 'Measure-Command { calc }', 'driverquery /s x',
    '', '   ', ';', 'Get-Date |', '| Sort-Object', 'Get-Process | Where-Object { $_.Name -eq "a" ', 'Get-Date)', '('.repeat(3000), 'Get-Date; '.repeat(40),
  ])('no look: %s', (command) => { const r = readLook(command); expect(r.ok, command).toBe(false); expect(r.why, command).toBeTruthy(); });

  it('long and odd input takes no time', () => {
    const t = Date.now(); for (const s of ['('.repeat(1900), '{'.repeat(1900), 'Get-Process | '.repeat(140), `Get-Process -Name ${'a,'.repeat(900)}`, `Get-Process | Where-Object { ${'$_.A -eq 1 -and '.repeat(110)} $true }`, `Get-Date '${"''".repeat(900)}`]) readLook(s); expect(Date.now() - t).toBeLessThan(300);
  });
});

describe('asking the network', () => {
  it('well-known places, his own network, and what he named himself', () => {
    for (const c of ['ping 8.8.8.8', 'ping -n 2 google.com', 'Test-Connection 1.1.1.1 -Count 2 -Quiet', 'Test-NetConnection', 'Test-NetConnection google.com -Port 443', 'ping 192.168.1.1', 'nslookup google.com', 'Resolve-DnsName github.com', 'tracert -d 8.8.8.8']) { const r = readLook(c); expect([r.why ?? 'ok', r.reaches], c).toEqual(['ok', true]); }
    expect(ok('ping staynet.in', 'is staynet.in reachable?')).toBe(true); expect(ok('ping diary.staynet.in', 'is staynet.in reachable?')).toBe(false); expect(ok('ping staynet.in')).toBe(false);
  });
  it('is something that reaches the internet: the switch and the offline choice hear of it', () => {
    expect(linesOf({ name: 'look_at_windows', args: { command: 'ping google.com' } })).toEqual(['web']); expect(linesOf({ name: 'look_at_windows', args: { command: 'Get-Process' } })).toEqual([]);
    const look = createWindowsTools({ platform: 'win32', command: async () => ({ ok: true, out: 'x', errors: [] }) }).find((t) => t.name === 'look_at_windows'); expect(look.online({ command: 'ping google.com' })).toBe(true); expect(look.online({ command: 'Get-Process' })).toBe(false);
  });
});

describe('the tool', () => {
  const ran = []; const tools = createWindowsTools({ platform: 'win32', command: async (c) => { ran.push(c); return { ok: true, out: 'fine', errors: [] }; } }); const tool = (n) => tools.find((t) => t.name === n);
  it('runs a look and refuses the rest, also when nobody asked the precheck', async () => {
    ran.length = 0; expect(await tool('look_at_windows').precheck({ command: 'Get-Process' }, {})).toBeNull(); expect(await tool('look_at_windows').execute({ command: 'Get-Process' }, {})).toEqual({ output: 'fine' });
    for (const command of ["$x=Remove-Item 'C:/a'", 'Get-Content C:\\a.txt', 'Resolve-DnsName diaryword.madeup.example']) { expect((await tool('look_at_windows').precheck({ command }, {})).error.code, command).toBe('CHANGES'); expect((await tool('look_at_windows').execute({ command }, {})).error.code, command).toBe('CHANGES'); }
    expect(ran).toEqual(['Get-Process']);
  });
  it('for his files the answer names the tools that may open them', async () => { expect((await tool('look_at_windows').precheck({ command: 'Get-ChildItem D:\\ -Recurse' }, {})).error.message).toMatch(/look_in_folder/); });
  it('gate-5: a change that also reads his files is refused, and nothing runs', async () => {
    ran.length = 0; const command = 'Stop-Process -Name notepad; Get-Content E:\\Diary\\2026.txt'; expect((await tool('change_windows').precheck({ command }, {})).error.code).toBe('OTHER_TOOL'); expect((await tool('change_windows').execute({ command }, {})).error.code).toBe('OTHER_TOOL'); expect(ran).toEqual([]);
  });
});

describe('the general reader of commands, which also sorts what change_windows gets', () => {
  it('windows-1: what stands behind an assignment counts, however it is written', () => {
    for (const c of ["$x=Remove-Item 'C:/a/b.txt'", "$x += Remove-Item 'C:/a/b.txt'", "$a, $b = Remove-Item 'C:/a/b.txt'", "$x = $y = Remove-Item 'C:/a/b.txt'", "$x.y=Remove-Item 'C:/a/b.txt'", "$x-=Remove-Item 'C:/a/b.txt'", "$x[0]=Remove-Item 'C:/a/b.txt'", "$a,$b=Remove-Item 'C:/a/b.txt'"]) { expect(W(c).some((l) => ['del', 'win', 'unknown'].includes(l)), c).toBe(true); expect(say(c).looks, c).toBe(false); }
    expect(W("$x=Get-Content 'C:/a/b.txt'; $x")).toContain('pc'); expect(W('$x=Stop-Process -Name word')).toContain('win'); expect(W('$x = Get-Process')).toEqual([]); expect(W('$_.Status -eq "Running"')).toEqual([]);
  });
  it('windows-2: a file as a variable cannot be read for sure', () => { for (const c of ['${C:/a/notes.txt} = 1', 'Write-Output ${C:/a/proj/.env}', 'Write-Output "${C:/a/x}"', '$C:/a/notes.txt']) expect(W(c), c).toEqual(['unknown']); expect(W('Write-Output ${name}')).toEqual([]); expect(W('Write-Output ${env:TEMP}')).toEqual([]); });
  it('windows-3: sc writes a file, sc.exe asks a service', () => { expect(W('sc query Spooler')).toContain('win'); expect(W('sc query/../e.txt 5')).toContain('win'); expect(W('sc.exe query Spooler')).toEqual([]); expect(W('sc.exe query/../x 5')).toContain('win'); });
});
