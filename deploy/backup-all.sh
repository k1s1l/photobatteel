#!/usr/bin/env bash
# Daily copy of every bot's database in /opt/bots/*:
#   - saved on the server in /opt/backups/<bot>/<bot>-YYYY-MM-DD_HHMM.dump (kept 365 days);
#   - sent as a file to the bot's first admin in Telegram, so a copy survives even if the
#     server is lost (Telegram accepts files from bots up to 50 MB; bigger copies stay on the server).
# Restore a copy:  bash install-bot.sh NAME archive.zip  with the copy placed next to it as NAME.dump
set -uo pipefail

KEEP_DAYS=365
TELEGRAM_LIMIT=$((49 * 1024 * 1024))

for DIR in /opt/bots/*/; do
  [ -f "$DIR/docker-compose.yml" ] && [ -f "$DIR/.env" ] || continue
  NAME="$(basename "$DIR")"
  OUT="/opt/backups/$NAME"
  mkdir -p "$OUT"
  chmod 700 /opt/backups "$OUT"
  FILE="$OUT/$NAME-$(date +%Y-%m-%d_%H%M).dump"

  if (cd "$DIR" && docker compose -p "$NAME" exec -T postgres pg_dump -U photobattle -d photobattle -Fc) > "$FILE" 2>/dev/null && [ -s "$FILE" ]; then
    chmod 600 "$FILE"
    echo "$(date '+%F %T') $NAME: saved $FILE ($(du -h "$FILE" | cut -f1))"
  else
    rm -f "$FILE"
    echo "$(date '+%F %T') $NAME: BACKUP FAILED" >&2
    continue
  fi

  # Off-server copy: the bot sends the file to its first admin.
  TOKEN="$(grep -E '^BOT_TOKEN=' "$DIR/.env" | head -n1 | cut -d= -f2-)"
  ADMIN="$(grep -E '^ADMIN_IDS=' "$DIR/.env" | head -n1 | cut -d= -f2- | cut -d, -f1 | tr -d ' ')"
  SIZE="$(stat -c %s "$FILE")"
  if [ -n "$TOKEN" ] && [ -n "$ADMIN" ]; then
    if [ "$SIZE" -le "$TELEGRAM_LIMIT" ]; then
      curl -sS -o /dev/null --max-time 300 \
        --form-string "chat_id=$ADMIN" \
        --form-string "caption=💾 Копия базы $NAME за $(date '+%d.%m.%Y'). Сохрани этот файл — по нему всё восстанавливается." \
        -F "document=@$FILE" \
        "https://api.telegram.org/bot$TOKEN/sendDocument" \
        && echo "$(date '+%F %T') $NAME: copy sent to Telegram"
    else
      curl -sS -o /dev/null --max-time 60 \
        --form-string "chat_id=$ADMIN" \
        --form-string "text=💾 Копия базы $NAME сохранена на сервере ($(du -h "$FILE" | cut -f1)) — она больше 50 МБ, поэтому в Telegram не отправлена. Включи бэкапы сервера у хостинга." \
        "https://api.telegram.org/bot$TOKEN/sendMessage" >/dev/null
    fi
  fi

  find "$OUT" -name "$NAME-*.dump" -mtime +"$KEEP_DAYS" -delete
done
