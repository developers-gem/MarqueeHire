#!/bin/sh
# Runs backup.sh every day at BACKUP_HOUR (UTC, default 02). A failed run is retried once after 30 minutes.
set -u
HOUR="${BACKUP_HOUR:-02}"
[ "${BACKUP_ON_START:-false}" = "true" ] && /usr/local/bin/backup.sh
while true; do
  now=$(date -u +%s); next=$(date -u -d "$(date -u +%F) ${HOUR}:00" +%s)
  [ "$next" -le "$now" ] && next=$((next + 86400))
  sleep $((next - now))
  /usr/local/bin/backup.sh || { echo "[backup] run failed — retrying in 30 minutes"; sleep 1800; /usr/local/bin/backup.sh || echo "[backup] RETRY FAILED"; }
done
