#!/bin/sh
# Nightly snapshot inside the data volume: VACUUM INTO for the database and a
# tarball of media, then both are copied to R2 under vactor/ (Mondays also into
# vactor/weekly/). Keeps 7 daily generations locally and remotely, plus 4
# weekly ones. The .last-success marker is what the compose healthcheck reads.
set -eu

data="${DATA_DIR:-/data}"
backups="$data/backups"
stamp="$(date +%F)"
marker="$backups/.last-success"

: "${R2_BUCKET:?R2_BUCKET is required: off-site backup cannot run without it}"
: "${R2_ENDPOINT:?R2_ENDPOINT is required: off-site backup cannot run without it}"
: "${R2_ACCESS_KEY_ID:?R2_ACCESS_KEY_ID is required: off-site backup cannot run without it}"
: "${R2_SECRET_ACCESS_KEY:?R2_SECRET_ACCESS_KEY is required: off-site backup cannot run without it}"

# rclone r2: remote built from the environment, so no credentials touch the disk.
export RCLONE_CONFIG_R2_TYPE=s3 \
  RCLONE_CONFIG_R2_PROVIDER=Cloudflare \
  RCLONE_CONFIG_R2_ACCESS_KEY_ID="$R2_ACCESS_KEY_ID" \
  RCLONE_CONFIG_R2_SECRET_ACCESS_KEY="$R2_SECRET_ACCESS_KEY" \
  RCLONE_CONFIG_R2_ENDPOINT="$R2_ENDPOINT" \
  RCLONE_CONFIG_R2_ACL=private \
  RCLONE_CONFIG_R2_NO_CHECK_BUCKET=true
bucket="r2:$R2_BUCKET/vactor"

mkdir -p "$backups/db" "$backups/media" "$data/media"
rm -f "$marker"
trap 'rc=$?; [ "$rc" -eq 0 ] || echo "backup FAILED (exit $rc) at $(date -Is)" >&2' EXIT

rm -f "$backups/db/$stamp.db"
sqlite3 -cmd ".timeout 5000" "$data/vactor.db" "VACUUM INTO '$backups/db/$stamp.db'"
tar -czf "$backups/media/$stamp.tar.gz" -C "$data/media" .

for f in "$backups/db/$stamp.db" "$backups/media/$stamp.tar.gz"; do
  kind="$(basename "$(dirname "$f")")"
  name="$(basename "$f")"
  rclone copy --stats-one-line "$f" "$bucket/$kind/"
  remote="$(rclone lsl "$bucket/$kind/$name" | awk 'NR == 1 {print $1}')"
  if [ "${remote:-}" != "$(stat -c %s "$f")" ]; then
    echo "off-site copy $kind/$name missing or truncated (local $(stat -c %s "$f") bytes, remote ${remote:-none}), keeping it locally" >&2
    exit 1
  fi
  if [ "$(date +%u)" = 1 ]; then
    rclone copyto "$bucket/$kind/$name" "$bucket/weekly/$kind/$name"
  fi
done

# Local snapshots are deleted only once the same object is on the remote.
for f in "$backups"/db/*.db "$backups"/media/*.tar.gz; do
  [ -f "$f" ] || continue
  [ -n "$(find "$f" -mtime +7)" ] || continue
  kind="$(basename "$(dirname "$f")")"
  name="$(basename "$f")"
  if [ -n "$(rclone lsf "$bucket/$kind/$name")" ]; then
    rm -f "$f"
  else
    echo "keeping local $kind/$name: no copy on the remote" >&2
  fi
done

rclone delete "$bucket/db" --min-age 7d
rclone delete "$bucket/media" --min-age 7d
rclone delete "$bucket/weekly" --min-age 28d

touch "$marker"
echo "Backup $stamp written to $backups and uploaded to $bucket"
