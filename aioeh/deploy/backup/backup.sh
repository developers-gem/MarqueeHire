#!/bin/sh
# One backup run: database (mongodump, gzip archive) + media files → BACKUP_REMOTE (rclone remote), then retention.
#   MONGODB_URI            source database
#   BACKUP_REMOTE          e.g. "s3:aioeh-backups" (rclone remote:bucket[/prefix]); configure the remote via RCLONE_CONFIG_* env vars
#   BACKUP_RETENTION_DAYS  keep database archives this long (default 35)
#   MEDIA_DIR              local media to copy (default /media; skip when MEDIA_PROVIDER=cloudinary)
set -eu
: "${MONGODB_URI:?}" "${BACKUP_REMOTE:?}"
STAMP=$(date -u +%Y-%m-%dT%H%M%SZ)
KEEP="${BACKUP_RETENTION_DAYS:-35}"
echo "[backup] ${STAMP} database → ${BACKUP_REMOTE}/db/aioeh-${STAMP}.archive.gz"
mongodump --uri="$MONGODB_URI" --archive --gzip --quiet | rclone rcat "${BACKUP_REMOTE}/db/aioeh-${STAMP}.archive.gz"
# verify: the archive must be listable and non-trivial
SIZE=$(rclone size --json "${BACKUP_REMOTE}/db/aioeh-${STAMP}.archive.gz" | sed -n 's/.*"bytes":\([0-9]*\).*/\1/p')
[ "${SIZE:-0}" -gt 10000 ] || { echo "[backup] FAILED: archive is only ${SIZE:-0} bytes"; exit 1; }
if [ -d "${MEDIA_DIR:-/media}" ] && [ "$(ls -A "${MEDIA_DIR:-/media}" 2>/dev/null)" ]; then
  echo "[backup] media → ${BACKUP_REMOTE}/media (changed/deleted files kept under media-history/${STAMP})"
  rclone sync "${MEDIA_DIR:-/media}" "${BACKUP_REMOTE}/media" --backup-dir "${BACKUP_REMOTE}/media-history/${STAMP}" --fast-list
fi
echo "[backup] pruning database archives older than ${KEEP} days"
rclone delete "${BACKUP_REMOTE}/db" --min-age "${KEEP}d"
rclone delete "${BACKUP_REMOTE}/media-history" --min-age "${KEEP}d" --rmdirs 2>/dev/null || true
echo "[backup] OK ${SIZE} bytes"
[ -n "${BACKUP_HEARTBEAT_URL:-}" ] && wget -q -O /dev/null "$BACKUP_HEARTBEAT_URL" || true
