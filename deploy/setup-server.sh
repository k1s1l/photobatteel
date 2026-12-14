#!/usr/bin/env bash
# Photo Battle bot: one-time setup on a fresh Ubuntu server (Hetzner etc.).
# Put this script and photobattle-bot.zip in the same folder (e.g. /root) and run as root:
#   bash setup-server.sh
# Tokens are typed here on the server and never leave it.
# Optional: a copy of an old database (pg_dump -Fc) named railway.dump in the same folder is restored once.
set -euo pipefail

cd "$(dirname "$0")"

echo "== 1/5 Installing Docker and unzip =="
if ! command -v docker >/dev/null 2>&1; then
  curl -fsSL https://get.docker.com | sh
fi
apt-get install -y unzip >/dev/null

echo "== 2/5 Unpacking the bot =="
if [ ! -d photobattle-bot ]; then
  unzip -q photobattle-bot.zip
fi
cd photobattle-bot

echo "== 3/5 Settings (typed here, stay on this server) =="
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
  echo "Saved to $(pwd)/.env"
else
  echo ".env already exists - keeping it"
fi

echo "== 4/5 Starting the database =="
docker compose up -d postgres redis
for i in $(seq 1 30); do
  if docker compose exec -T postgres pg_isready -U photobattle -d photobattle >/dev/null 2>&1; then break; fi
  sleep 2
done

if [ -f ../railway.dump ] && [ ! -f .restored ]; then
  echo "== Restoring the old database from railway.dump =="
  docker compose cp ../railway.dump postgres:/tmp/railway.dump
  docker compose exec -T postgres pg_restore -U photobattle -d photobattle --no-owner --no-privileges --clean --if-exists /tmp/railway.dump || true
  touch .restored
fi

echo "== 5/5 Building and starting the bot (a few minutes the first time) =="
docker compose up -d --build bot
sleep 20
docker compose ps
echo
echo "Last lines of the bot log:"
docker compose logs --tail=30 bot
echo
echo "Done. Check the bot in Telegram: /admin"
echo "Logs later:      cd $(pwd) && docker compose logs -f bot"
echo "Restart later:   cd $(pwd) && docker compose restart bot"
