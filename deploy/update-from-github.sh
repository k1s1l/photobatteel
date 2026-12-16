#!/usr/bin/env bash
# Installs or updates a bot straight from its GitHub repository (no zip to upload).
#
#   bash update-from-github.sh NAME OWNER/REPO [BRANCH]
#   e.g.  bash update-from-github.sh photobattle k1s1l/photobatteel
#
# The repository is private, so the first run asks for a GitHub token with read-only
# access to it (GitHub → Settings → Developer settings → Fine-grained tokens →
# Repository access: this repository → Permissions: Contents: Read-only).
# The token is saved in /opt/bots/.github-token (readable by root only) and reused.
set -euo pipefail

NAME="${1:-}"
REPO="${2:-}"
BRANCH="${3:-main}"
if ! [[ "$NAME" =~ ^[A-Za-z0-9_-]{2,30}$ ]] || ! [[ "$REPO" =~ ^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$ ]]; then
  echo "Usage: bash update-from-github.sh NAME OWNER/REPO [BRANCH]" >&2
  exit 1
fi
HERE="$(cd "$(dirname "$0")" && pwd)"
TOKEN_FILE=/opt/bots/.github-token
mkdir -p /opt/bots

if [ ! -s "$TOKEN_FILE" ]; then
  read -rsp "GitHub token (read-only, typed here, not shown): " TOKEN; echo
  umask 077
  printf '%s' "$TOKEN" > "$TOKEN_FILE"
fi

if ! command -v unzip >/dev/null || ! command -v curl >/dev/null; then
  apt-get update -qq && DEBIAN_FRONTEND=noninteractive apt-get install -y -qq unzip curl
fi

WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
echo "== Downloading $REPO ($BRANCH) =="
curl -fsSL -H "Authorization: Bearer $(cat "$TOKEN_FILE")" -H "Accept: application/vnd.github+json" \
  -o "$WORK/$NAME.zip" "https://api.github.com/repos/$REPO/zipball/$BRANCH"

# The repository keeps the installer scripts too: use its latest version.
unzip -q "$WORK/$NAME.zip" -d "$WORK/src"
SCRIPTS="$(find "$WORK/src" -maxdepth 3 -path '*/deploy/install-bot.sh' -printf '%h\n' | head -n1)"
[ -n "$SCRIPTS" ] || SCRIPTS="$HERE"
bash "$SCRIPTS/install-bot.sh" "$NAME" "$WORK/$NAME.zip"
