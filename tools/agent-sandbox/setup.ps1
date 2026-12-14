# One-time setup of the agent sandbox for Local-LLM (book P3.8a, adapted - see docs/STATUS.md, P3.8).
# Run it yourself in a normal PowerShell window (not as admin):
#   powershell -ExecutionPolicy Bypass -File E:\Projects\Local-LLM\tools\agent-sandbox\setup.ps1
#
# What it does (about 10-15 minutes; about 3 GB on E:; downloads Ubuntu, Node 22 and npm packages):
#   1. Installs a SEPARATE Ubuntu 24.04 called LocalLLM-Agent into E:\WSL\LocalLLM-Agent.
#      Your own "Ubuntu" is not touched.
#   2. Inside it, as root: user "agent" (no password, no sudo), Node 22, git, and the locks in /etc/wsl.conf:
#      default user agent, no C:/D:/E: drives, cannot start Windows programs, no systemd (saves RAM).
#   3. Restarts it and checks that the locks hold.
#   4. Copies this repository into /home/agent/ws/Local-LLM (as a git bundle), runs npm ci for backend and
#      frontend, and runs the backend tests there.
#   5. Prints the line to add to backend\.env.
# It stops at the first error and says which step failed. Running it again skips what is already done.
# To remove the sandbox later (this deletes everything inside it): wsl --unregister LocalLLM-Agent
param(
  [string]$Name = 'LocalLLM-Agent',
  [string]$Location = 'E:\WSL\LocalLLM-Agent',
  [string]$Branch = 'testing-building',
  # The official Ubuntu 24.04 WSL image (URL and SHA-256 from Microsoft's DistributionInfo.json).
  [string]$Image = 'E:\WSL\cache\Ubuntu-24.04.wsl'
)
$ImageUrl = 'https://releases.ubuntu.com/24.04.5/ubuntu-24.04.5-wsl-amd64.wsl'
$ImageSha256 = 'BB415D824822C4B878125729AF451A5D18FB13D1CF5CBED9A7393AD64AC6039E'
$ErrorActionPreference = 'Stop'
$env:WSL_UTF8 = '1'
$repo = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$unc = "\\wsl.localhost\$Name"

function Step([string]$text) { Write-Host ''; Write-Host "== $text" -ForegroundColor Cyan }
function Run([string]$user, [string]$command) {
  & wsl.exe -d $Name -u $user -- bash -c $command
  if ($LASTEXITCODE -ne 0) { throw "This step failed (exit $LASTEXITCODE): $command" }
}
function Ask([string]$user, [string]$command) {
  # An empty user means the distro's default user.
  if ($user) { $out = & wsl.exe -d $Name -u $user -- bash -c $command } else { $out = & wsl.exe -d $Name -- bash -c $command }
  return (($out | Out-String).Trim())
}

# A WSL command that may hang (WSL itself stuck) gets a time limit instead of freezing this window.
function Limited([int]$seconds, [scriptblock]$block, [object[]]$arguments = @()) {
  $j = Start-Job -ScriptBlock $block -ArgumentList $arguments
  if (-not (Wait-Job $j -Timeout $seconds)) {
    Stop-Job $j; Remove-Job $j -Force
    throw "WSL did not answer within $seconds s. Run: wsl --shutdown   (if that hangs too, restart the laptop), then run this script again."
  }
  $out = Receive-Job $j; Remove-Job $j -Force
  return $out
}

Step "1/5 Install $Name"
$names = Limited 30 { $env:WSL_UTF8 = '1'; & wsl.exe --list --quiet } | ForEach-Object { ($_ -replace "`0", '').Trim() } | Where-Object { $_ }
if ($names -contains $Name) {
  $ok = Limited 90 { param($n) $env:WSL_UTF8 = '1'; & wsl.exe -d $n -u root -- true; $LASTEXITCODE } @($Name)
  if (@($ok)[-1] -ne 0) {
    throw "$Name exists but does not start (a half-finished install). Remove it with:  wsl --unregister $Name   (this deletes only that sandbox, never your Ubuntu). Then run this script again."
  }
  Write-Host "$Name already exists and starts - skipping the install."
} else {
  $drive = (Split-Path -Qualifier $Location).TrimEnd(':')
  $free = (Get-PSDrive $drive).Free / 1GB
  if ($free -lt 10) { throw "Only $([math]::Round($free, 1)) GB free on ${drive}: - at least 10 GB are needed." }
  if (-not (Test-Path $Image)) {
    Write-Host 'Downloading Ubuntu 24.04 (about 370 MB)...'
    New-Item -ItemType Directory -Force (Split-Path -Parent $Image) | Out-Null
    $ProgressPreference = 'SilentlyContinue' # the progress bar makes Invoke-WebRequest very slow in PowerShell 5.1
    Invoke-WebRequest -Uri $ImageUrl -OutFile $Image -UseBasicParsing
  }
  $hash = (Get-FileHash $Image -Algorithm SHA256).Hash
  if ($hash -ne $ImageSha256) { throw "$Image is not the official Ubuntu image (SHA-256 $hash). Move it away and run this script again to download it fresh." }
  # wsl --import (not wsl --install, which froze at 0.0% here on 2026-12-14). Sizes are printed so you can see it work.
  New-Item -ItemType Directory -Force $Location | Out-Null
  $p = Start-Process -FilePath 'wsl.exe' -ArgumentList @('--import', $Name, "`"$Location`"", "`"$Image`"", '--version', '2') -NoNewWindow -PassThru
  $null = $p.Handle # keeps the exit code readable after the process ends
  $vhd = Join-Path $Location 'ext4.vhdx'
  $last = -1; $still = 0; $warned = $false
  while (-not $p.HasExited) {
    Start-Sleep -Seconds 10
    $size = if (Test-Path $vhd) { (New-Object IO.FileInfo $vhd).Length } else { 0 }
    Write-Host ('  importing... disk so far {0:N0} MB' -f ($size / 1MB))
    if ($size -eq $last) { $still += 10 } else { $still = 0; $last = $size }
    if ($still -ge 600 -and -not $warned) {
      $warned = $true
      Write-Warning 'No progress for 10 minutes. If it stays like this: press Ctrl+C, run  wsl --shutdown  and  wsl --unregister LocalLLM-Agent , then run this script again.'
    }
  }
  if ($p.ExitCode -ne 0) { throw "wsl --import failed (exit $($p.ExitCode))." }
  Write-Host 'Imported.'
}

Step '2/5 User agent, Node 22, git and the locks (as root inside the sandbox)'
# Start it first and copy to /var/tmp: the Ubuntu image boots with systemd, which empties /tmp at every start, so a
# file copied into /tmp while it starts can vanish (it did on 2026-12-14).
Run 'root' 'true'
Copy-Item (Join-Path $PSScriptRoot 'setup-root.sh') "$unc\var\tmp\setup-root.sh" -Force
Run 'root' 'bash /var/tmp/setup-root.sh'

Step '3/5 Restart and check the locks'
& wsl.exe --terminate $Name | Out-Null
$who = Ask '' 'whoami'
# What is mounted, not whether a folder exists: the first start leaves empty /mnt/c, /mnt/d, /mnt/e folders behind.
$drives = Ask 'agent' 'if grep -qE '' /mnt/[a-z] '' /proc/mounts; then echo visible; else echo none; fi'
$interop = Ask 'agent' 'if ls /proc/sys/fs/binfmt_misc 2>/dev/null | grep -qi wslinterop; then echo on; else echo off; fi'
Write-Host "default user: $who | Windows drives: $drives | Windows programs: $interop"
if ($who -ne 'agent') { throw "The default user is '$who', not 'agent'." }
if ($drives -ne 'none') { throw 'The Windows drives are still visible inside the sandbox.' }
if ($interop -ne 'off') { Write-Warning 'Windows interop still looks enabled. Run: wsl --shutdown, then this script again.' }

Step "4/5 Copy the repository ($Branch) into the sandbox, npm ci, backend tests"
$state = Ask 'agent' 'if [ -d ~/ws/Local-LLM/.git ]; then echo exists; else echo missing; fi'
if ($state -eq 'exists') {
  Write-Host 'The clone already exists - skipping the copy.'
} else {
  & git -C $repo bundle create "$unc\home\agent\incoming\base.bundle" $Branch
  if ($LASTEXITCODE -ne 0) { throw 'git bundle create failed.' }
  Run 'agent' "git clone -q -b $Branch ~/incoming/base.bundle ~/ws/Local-LLM && git -C ~/ws/Local-LLM update-ref refs/remotes/source/$Branch HEAD"
}
# Files the backend writes through \\wsl.localhost must belong to agent, or the agent could not change them later.
$probe = "$unc\home\agent\ws\Local-LLM\.probe-from-windows"
Set-Content -Path $probe -Value 'probe'
$owner = Ask 'agent' 'stat -c %U ~/ws/Local-LLM/.probe-from-windows'
Remove-Item $probe
Write-Host "a file written from Windows belongs to: $owner"
if ($owner -ne 'agent') { Write-Warning "Files written from Windows belong to '$owner', not 'agent'. Tell Claude." }
Run 'agent' 'cd ~/ws/Local-LLM/backend && npm ci --no-audit --no-fund --loglevel=error'
Run 'agent' 'cd ~/ws/Local-LLM/frontend && npm ci --no-audit --no-fund --loglevel=error'
Run 'agent' 'set -o pipefail; cd ~/ws/Local-LLM/backend && npm test --silent 2>&1 | tail -n 6'

Step '5/5 Done'
Write-Host 'Add this line to E:\Projects\Local-LLM\backend\.env (or add it to your WORKSPACES line with a ;), then restart the backend:'
Write-Host ''
Write-Host "WORKSPACES=$unc\home\agent\ws\Local-LLM" -ForegroundColor Green
Write-Host ''
Write-Host 'Do not also add E:\Projects\Local-LLM itself as an agent workspace: the agent works only in its clone.'
