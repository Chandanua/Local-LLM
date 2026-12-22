#!/bin/bash
# MASTER I (I1, I3.4): uv, a `python` command and ONE ready Python environment inside the LocalLLM-Agent box.
# Runs as the user `agent` (never root). Safe to run again: it skips what is already there.
#   wsl.exe -d LocalLLM-Agent --user agent -- bash /path/to/setup-python.sh
# Needs the network for this one run (GitHub for uv, PyPI for the wheels). Afterwards the agent's own commands run
# WITHOUT network (backend/src/sandbox/wsl.js); new packages come only through Jarvis's own package helper.
set -euo pipefail

UV_VERSION="0.14.0"
UV_SHA256="5ef099434875a9c9178db4c6d058b829f9b0619aaf9258ee38dec848acc216b9" # uv-x86_64-unknown-linux-gnu.tar.gz, GitHub release digest
UV_URL="https://github.com/astral-sh/uv/releases/download/${UV_VERSION}/uv-x86_64-unknown-linux-gnu.tar.gz"
BIN="$HOME/.local/bin"
ENV_DIR="$HOME/.jarvis/py"
# The everyday set (MASTER I 3.4). Wheels only: nothing is compiled and no package's own install code runs.
PACKAGES=(qrcode pillow pandas openpyxl XlsxWriter python-docx python-pptx pypdf pdfplumber reportlab matplotlib
  numpy requests beautifulsoup4 lxml opencv-python-headless imageio-ffmpeg)

[ "$(id -u)" -ne 0 ] || { echo "run this as the agent user, not root" >&2; exit 1; }
mkdir -p "$BIN" "$HOME/.jarvis"

if ! "$BIN/uv" --version 2>/dev/null | grep -q " ${UV_VERSION}"; then
  tmp=$(mktemp -d)
  curl -fsSL --proto '=https' -o "$tmp/uv.tar.gz" "$UV_URL"
  echo "${UV_SHA256}  $tmp/uv.tar.gz" | sha256sum -c --quiet -
  tar -xzf "$tmp/uv.tar.gz" -C "$tmp"
  install -m 0755 "$tmp/uv-x86_64-unknown-linux-gnu/uv" "$tmp/uv-x86_64-unknown-linux-gnu/uvx" "$BIN/"
  rm -rf "$tmp"
fi
echo "$("$BIN/uv" --version)"

# The environment uses the system Python 3.12 (no download), so `python` is the same interpreter the box already has.
[ -x "$ENV_DIR/bin/python" ] || "$BIN/uv" venv --quiet --python /usr/bin/python3 "$ENV_DIR"
"$BIN/uv" pip install --quiet --python "$ENV_DIR/bin/python" --only-binary :all: --index-url https://pypi.org/simple "${PACKAGES[@]}"

# `pip` inside a command cannot reach the internet; say so in words a small model understands, instead of a network error.
cat > "$ENV_DIR/bin/pip" <<'EOF'
#!/bin/sh
echo "pip cannot download here: commands have no internet. Use the add_package tool to add a Python package (it is then importable at once)." >&2
exit 3
EOF
chmod 0755 "$ENV_DIR/bin/pip"
ln -sf pip "$ENV_DIR/bin/pip3"

"$ENV_DIR/bin/python" - <<'EOF'
import importlib.util, sys
mods = ["qrcode", "PIL", "pandas", "openpyxl", "xlsxwriter", "docx", "pptx", "pypdf", "pdfplumber", "reportlab", "matplotlib",
        "numpy", "requests", "bs4", "lxml", "cv2", "imageio_ffmpeg"]
bad = [m for m in mods if importlib.util.find_spec(m) is None]
print(f"python {sys.version.split()[0]} at {sys.executable}; {len(mods) - len(bad)} of {len(mods)} packages import")
sys.exit(1 if bad else 0)
EOF
du -sh "$ENV_DIR" | cut -f1 | sed 's/^/environment size: /'
