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
  [string]$Branch = 'testing-building'
)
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

Step "1/5 Install $Name"
$have = (& wsl.exe --list --quiet) | ForEach-Object { ($_ -replace "`0", '').Trim() } | Where-Object { $_ -eq $Name }
if ($have) {
  Write-Host "$Name already exists - skipping the install."
} else {
  $drive = (Split-Path -Qualifier $Location).TrimEnd(':')
  $free = (Get-PSDrive $drive).Free / 1GB
  if ($free -lt 10) { throw "Only $([math]::Round($free, 1)) GB free on ${drive}: - at least 10 GB are needed." }
  New-Item -ItemType Directory -Force (Split-Path -Parent $Location) | Out-Null
  & wsl.exe --install Ubuntu-24.04 --name $Name --location $Location --no-launch
  if ($LASTEXITCODE -ne 0) { throw "wsl --install failed (exit $LASTEXITCODE). If it does not know --name or --location, run: wsl --update" }
}

Step '2/5 User agent, Node 22, git and the locks (as root inside the sandbox)'
Copy-Item (Join-Path $PSScriptRoot 'setup-root.sh') "$unc\tmp\setup-root.sh" -Force
Run 'root' 'bash /tmp/setup-root.sh'

Step '3/5 Restart and check the locks'
& wsl.exe --terminate $Name | Out-Null
$who = Ask '' 'whoami'
$drives = Ask 'agent' 'if [ -e /mnt/c ] || [ -e /mnt/d ] || [ -e /mnt/e ]; then echo visible; else echo none; fi'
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
