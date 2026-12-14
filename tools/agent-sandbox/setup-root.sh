#!/bin/bash
# Runs as root inside the LocalLLM-Agent distro (setup.ps1 starts it). Safe to run again.
# $1: the ONE Windows folder the sandbox may see (default E:\AgentWS), mounted at /home/agent/ws.
set -euo pipefail
WIN_WS="${1:-E:\\AgentWS}"

# The agent user: no password (nobody logs in as it; the backend runs commands as it), not in the sudo group.
id agent >/dev/null 2>&1 || useradd --create-home --shell /bin/bash agent
passwd -l agent >/dev/null

# Node 22 and git (NodeSource packages, as in the book's P3.8a).
if ! command -v node >/dev/null 2>&1 || ! node --version | grep -q '^v22\.'; then
  apt-get update -qq
  DEBIAN_FRONTEND=noninteractive apt-get install -y -qq ca-certificates curl git gnupg >/dev/null
  curl -fsSL https://deb.nodesource.com/setup_22.x | bash - >/dev/null
  DEBIAN_FRONTEND=noninteractive apt-get install -y -qq nodejs >/dev/null
fi
command -v git >/dev/null 2>&1 || DEBIAN_FRONTEND=noninteractive apt-get install -y -qq git >/dev/null

# The agent's workspace: only this one Windows folder, mounted from /etc/fstab at every start (fstab writes a
# backslash as \134). metadata keeps Linux permissions; the files belong to agent inside Linux.
mkdir -p /home/agent/ws
chown agent:agent /home/agent/ws
SOURCE=$(printf '%s' "$WIN_WS" | sed 's/\\/\\134/g')
LINE="$SOURCE /home/agent/ws drvfs metadata,uid=$(id -u agent),gid=$(id -g agent),umask=022 0 0"
touch /etc/fstab
grep -v ' /home/agent/ws drvfs ' /etc/fstab > /etc/fstab.new || true
echo "$LINE" >> /etc/fstab.new
mv /etc/fstab.new /etc/fstab

# The locks. They take effect after the distro restarts (setup.ps1 does that). No drive is mounted automatically
# (only the fstab line above), and Linux cannot start Windows programs.
cat > /etc/wsl.conf <<'EOF'
# LocalLLM-Agent sandbox (Local-LLM P3.8). Written by tools/agent-sandbox/setup-root.sh.
[boot]
systemd=false

[user]
default=agent

[automount]
enabled=false
mountFsTab=true

[interop]
enabled=false
appendWindowsPath=false
EOF

su - agent -c 'git config --global init.defaultBranch main && git config --global advice.detachedHead false'
echo "node $(node --version), npm $(npm --version), $(git --version); workspace $WIN_WS -> /home/agent/ws"
exit 0
