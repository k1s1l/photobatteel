#!/usr/bin/env bash
# Auto-update: every few minutes checks the `production` branch on GitHub and installs it when it changed.
# Set up once with:  bash /opt/bots/auto-update.sh setup
# The branch is moved only on purpose (when the owner says "install"), so a push to main never restarts the bot.
set -euo pipefail
NAME=photobattle
REPO=k1s1l/photobatteel
BRANCH=production
TOKEN_FILE=/opt/bots/.github-token
STATE=/opt/bots/$NAME/.deployed-sha
LOG=/var/log/$NAME-auto-update.log
SELF=/opt/bots/auto-update.sh

if [ "${1:-}" = "setup" ]; then
  mkdir -p /opt/bots
  [ "$(readlink -f "$0")" = "$SELF" ] || cp "$0" "$SELF"
  chmod 700 "$SELF"
  if [ ! -s "$TOKEN_FILE" ]; then
    read -rsp "GitHub token (read-only, typed here, not shown): " TOKEN; echo
    umask 077; printf '%s' "$TOKEN" > "$TOKEN_FILE"
  fi
  cat > /etc/systemd/system/$NAME-update.service <<UNIT
[Unit]
Description=Install new $NAME version from GitHub ($BRANCH)
[Service]
Type=oneshot
ExecStart=$SELF
UNIT
  cat > /etc/systemd/system/$NAME-update.timer <<UNIT
[Unit]
Description=Check $NAME updates every 2 minutes
[Timer]
OnBootSec=2min
OnUnitActiveSec=2min
[Install]
WantedBy=timers.target
UNIT
  systemctl daemon-reload
  systemctl enable --now $NAME-update.timer
  echo "OK: auto-update is on. Log: $LOG"
  exit 0
fi

# Same guards as a manual install: never over an unrestored backup, never without .env.
[ -f /opt/bots/$NAME/.env ] || exit 0
if [ -f /root/$NAME.dump ] && [ ! -f /opt/bots/$NAME/.restored ]; then exit 0; fi
exec 9>/run/$NAME-update.lock
flock -n 9 || exit 0
SHA="$(curl -fsS -H "Authorization: Bearer $(cat "$TOKEN_FILE")" -H "Accept: application/vnd.github.sha" \
  "https://api.github.com/repos/$REPO/commits/$BRANCH" || true)"
[[ "$SHA" =~ ^[0-9a-f]{40}$ ]] || exit 0
[ "$(cat "$STATE" 2>/dev/null || true)" = "$SHA" ] && exit 0
{
  echo "== $(date -Is) installing $SHA =="
  WORK="$(mktemp -d)"; trap 'rm -rf "$WORK"' EXIT
  curl -fsSL -H "Authorization: Bearer $(cat "$TOKEN_FILE")" -o "$WORK/$NAME.zip" \
    "https://api.github.com/repos/$REPO/zipball/$SHA"
  unzip -q "$WORK/$NAME.zip" -d "$WORK/src"
  SCRIPTS="$(find "$WORK/src" -maxdepth 3 -path '*/deploy/install-bot.sh' -printf '%h\n' | head -n1)"
  cp "$SCRIPTS/auto-update.sh" "$SELF.new" && chmod 700 "$SELF.new" && mv "$SELF.new" "$SELF"
  bash "$SCRIPTS/install-bot.sh" "$NAME" "$WORK/$NAME.zip" </dev/null
  echo "$SHA" > "$STATE"
  echo "== $(date -Is) done =="
} >>"$LOG" 2>&1
