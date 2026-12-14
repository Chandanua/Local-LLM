#!/bin/bash
# Runs as root inside the new LocalLLM-Agent distro (setup.ps1 starts it). Safe to run again.
set -euo pipefail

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

# The locks. They take effect after the distro restarts (setup.ps1 does that).
cat > /etc/wsl.conf <<'EOF'
# LocalLLM-Agent sandbox (Local-LLM P3.8). Written by tools/agent-sandbox/setup-root.sh.
[boot]
systemd=false

[user]
default=agent

[automount]
enabled=false
mountFsTab=false

[interop]
enabled=false
appendWindowsPath=false
EOF

su - agent -c 'mkdir -p ~/ws ~/incoming ~/outgoing && git config --global init.defaultBranch main && git config --global advice.detachedHead false'
echo "node $(node --version), npm $(npm --version), $(git --version)"
