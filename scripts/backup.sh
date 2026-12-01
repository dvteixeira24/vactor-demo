#!/bin/sh
# Nightly snapshot inside the data volume: VACUUM INTO for the database and a
# tarball of media. Seven days are kept, so disk use stays bounded.
set -eu

data="${DATA_DIR:-/data}"
backups="$data/backups"
stamp="$(date +%F)"
mkdir -p "$backups/db" "$backups/media" "$data/media"

rm -f "$backups/db/$stamp.db"
sqlite3 -cmd ".timeout 5000" "$data/vactor.db" "VACUUM INTO '$backups/db/$stamp.db'"
tar -czf "$backups/media/$stamp.tar.gz" -C "$data/media" .

find "$backups/db" -type f -mtime +7 -delete
find "$backups/media" -type f -mtime +7 -delete

echo "Backup $stamp written to $backups"
