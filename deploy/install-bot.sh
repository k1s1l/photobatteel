#!/usr/bin/env bash
# Installs (or updates) one bot on a server that may hold several bots.
#
#   bash install-bot.sh NAME ARCHIVE.zip
#
#   NAME     short name of the bot, e.g. photobattle or studywrite (letters, digits, - and _)
#   ARCHIVE  zip with the bot's code (as sent in the chat), e.g. photobattle-bot.zip
#
# Every bot lives in /opt/bots/NAME with its own database and Redis, and nothing is opened
# to the internet. Tokens are typed here on the server and stay in /opt/bots/NAME/.env.
# Running it again with a new archive updates the code and keeps the settings and data.
# Daily database copies: see backup-all.sh (installed and scheduled by this script).
set -euo pipefail

NAME="${1:-}"
ARCHIVE="${2:-}"
if ! [[ "$NAME" =~ ^[A-Za-z0-9_-]{2,30}$ ]] || [ ! -f "$ARCHIVE" ]; then
  echo "Usage: bash install-bot.sh NAME ARCHIVE.zip   (e.g. bash install-bot.sh photobattle photobattle-bot.zip)" >&2
  exit 1
fi
HERE="$(cd "$(dirname "$0")" && pwd)"
ARCHIVE="$(cd "$(dirname "$ARCHIVE")" && pwd)/$(basename "$ARCHIVE")"
DIR="/opt/bots/$NAME"

echo "== 1/6 Docker, unzip, cron =="
if ! command -v docker >/dev/null 2>&1; then
  curl -fsSL https://get.docker.com | sh
fi
apt-get install -y unzip cron >/dev/null
systemctl enable --now cron >/dev/null 2>&1 || true

echo "== 2/6 Code -> $DIR =="
mkdir -p "$DIR"
TMP="$(mktemp -d)"
unzip -q "$ARCHIVE" -d "$TMP"
SRC="$(find "$TMP" -maxdepth 2 -name docker-compose.yml -printf '%h\n' | head -n1)"
if [ -z "$SRC" ]; then echo "docker-compose.yml not found in the archive" >&2; exit 1; fi
# New code replaces the old one; settings (.env) and this server's override stay.
find "$DIR" -mindepth 1 -maxdepth 1 ! -name .env ! -name docker-compose.override.yml ! -name .restored -exec rm -rf {} +
cp -a "$SRC"/. "$DIR"/
rm -rf "$TMP"
cd "$DIR"

# Several bots on one server: nothing is published on host ports, so they never clash.
cat > docker-compose.override.yml <<'YML'
services:
  postgres:
    ports: !reset []
  redis:
    ports: !reset []
  bot:
    ports: !reset []
YML

echo "== 3/6 Settings (typed here, stay on this server) =="
if [ ! -f .env ]; then
  read -rp "BOT_TOKEN (from @BotFather): " BOT_TOKEN
  read -rp "CHANNEL_ID (e.g. -1001234567890): " CHANNEL_ID
  read -rp "ADMIN_IDS (your Telegram id, comma separated): " ADMIN_IDS
  read -rp "MONOBANK_TOKEN (Enter to skip): " MONOBANK_TOKEN
  POSTGRES_PASSWORD="$(head -c 24 /dev/urandom | od -An -tx1 | tr -d ' \n')"
  umask 077
  cat > .env <<ENV
BOT_TOKEN=${BOT_TOKEN}
CHANNEL_ID=${CHANNEL_ID}
ADMIN_IDS=${ADMIN_IDS}
POSTGRES_PASSWORD=${POSTGRES_PASSWORD}
BOT_MODE=polling
APP_ROLE=all
NODE_ENV=production
LOG_LEVEL=info
TIMEZONE=Europe/Kyiv
DEFAULT_LANGUAGE=uk
CARD_CURRENCY=UAH
PORT=8080
ENV
  if [ -n "${MONOBANK_TOKEN}" ]; then echo "MONOBANK_TOKEN=${MONOBANK_TOKEN}" >> .env; fi
  echo "Saved to $DIR/.env"
else
  echo ".env already exists - keeping it"
fi

echo "== 4/6 Database =="
docker compose -p "$NAME" up -d postgres redis
for i in $(seq 1 30); do
  if docker compose -p "$NAME" exec -T postgres pg_isready -U photobattle -d photobattle >/dev/null 2>&1; then break; fi
  sleep 2
done
# Optional one-time restore: put a pg_dump -Fc file next to the archive as NAME.dump
if [ -f "$(dirname "$ARCHIVE")/$NAME.dump" ] && [ ! -f .restored ]; then
  echo "== Restoring $NAME.dump =="
  docker compose -p "$NAME" cp "$(dirname "$ARCHIVE")/$NAME.dump" postgres:/tmp/restore.dump
  docker compose -p "$NAME" exec -T postgres pg_restore -U photobattle -d photobattle --no-owner --no-privileges --clean --if-exists /tmp/restore.dump || true
  touch .restored
fi

echo "== 5/6 Building and starting the bot (a few minutes the first time) =="
docker compose -p "$NAME" up -d --build bot

echo "== 6/6 Daily database copies =="
# The copy that came with this archive is the newest one; a file next to the installer may be old.
BACKUP_SRC="$DIR/deploy/backup-all.sh"
[ -f "$BACKUP_SRC" ] || BACKUP_SRC="$HERE/backup-all.sh"
install -m 0755 "$BACKUP_SRC" /opt/bots/backup-all.sh
( { crontab -l 2>/dev/null || true; } | { grep -v '/opt/bots/backup-all.sh' || true; } ; echo "15 4 * * * /opt/bots/backup-all.sh >> /var/log/bots-backup.log 2>&1" ) | crontab -
echo "Copies: every day at 04:15 into /opt/backups/<bot>/, kept 365 days, and sent to the first admin in Telegram."

sleep 15
docker compose -p "$NAME" ps
echo
docker compose -p "$NAME" logs --tail=30 bot
echo
echo "Done. Check the bot in Telegram: /admin"
echo "Logs:     cd $DIR && docker compose -p $NAME logs -f bot"
echo "Restart:  cd $DIR && docker compose -p $NAME restart bot"
echo "Update:   bash install-bot.sh $NAME new-archive.zip"
echo "Backup now: /opt/bots/backup-all.sh"
