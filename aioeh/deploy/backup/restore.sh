#!/bin/sh
# Restore a database archive (and optionally media) from BACKUP_REMOTE.
#   restore.sh list                                   → available archives
#   restore.sh db aioeh-2026-12-01T020000Z.archive.gz [TARGET_URI]   → restore (drops & replaces the aioeh collections)
#   restore.sh media /restore/media                   → copy media back to a directory
set -eu
: "${BACKUP_REMOTE:?}"
case "${1:-}" in
  list) rclone lsl "${BACKUP_REMOTE}/db" | sort -k2,3 ;;
  db)
    FILE="${2:?archive name}"; TARGET="${3:-${MONGODB_URI:?}}"
    echo "Restoring ${FILE} into ${TARGET%%@*}@… (collections in aioeh are replaced)."
    [ "${CONFIRM:-}" = "yes" ] || { echo "Set CONFIRM=yes to proceed."; exit 2; }
    rclone cat "${BACKUP_REMOTE}/db/${FILE}" | mongorestore --uri="$TARGET" --archive --gzip --drop --nsInclude 'aioeh.*'
    echo "Restore complete." ;;
  media) rclone copy "${BACKUP_REMOTE}/media" "${2:?target dir}" --progress ;;
  *) echo "usage: restore.sh list | db <archive> [uri] | media <dir>"; exit 1 ;;
esac
