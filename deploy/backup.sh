#!/bin/bash
# Daily backup for researchcenter.jkkniu.edu.bd
#  - MongoDB: daily compressed archive, kept 14 days, verified after creation
#  - Uploads: weekly (Sunday) tarball, kept 4 weeks
# Runs from cron as user jkkniu. Log: /var/www/rec_website/backup/scripts/backup.log
set -uo pipefail

BASE=/var/www/rec_website
COMPOSE_DIR=$BASE/rec
DB_DIR=$BASE/backup/mongo
UP_DIR=$BASE/backup/uploads
LOG=$BASE/backup/scripts/backup.log
STAMP=$(date +%Y%m%d_%H%M%S)
log(){ echo "$(date '+%F %T') $*" >> "$LOG"; }
fail(){ log "ERROR: $*"; exit 1; }

mkdir -p "$DB_DIR" "$UP_DIR"
umask 077
log "backup started"

# 1) Database (streamed straight to the host; nothing left inside the container)
DB_FILE="$DB_DIR/rec_mongo_$STAMP.archive.gz"
cd "$COMPOSE_DIR" || fail "compose dir missing"
# Runs a MongoDB tool inside the container, logged in as the administrator.
# The password is read from the container's environment and passed through a
# private temporary config file, so it never appears in a process list.
mongo_tool() {
  docker compose exec -T rec_mongo sh -c '
    cfg=$(mktemp) && chmod 600 "$cfg" &&
    printf "password: \"%s\"\n" "$MONGO_INITDB_ROOT_PASSWORD" > "$cfg" &&
    "$@" --config "$cfg" --username "$MONGO_INITDB_ROOT_USERNAME" --authenticationDatabase admin
    rc=$?; rm -f "$cfg"; exit $rc' sh "$@"
}

mongo_tool mongodump --quiet --archive --gzip --db RECDB > "$DB_FILE" \
  || fail "mongodump failed"
[ -s "$DB_FILE" ] || fail "database backup is empty"

# Verify the archive is readable (dry-run restore, writes nothing)
mongo_tool mongorestore --quiet --dryRun --archive --gzip < "$DB_FILE" \
  || fail "database backup failed verification"
log "database OK: $(basename "$DB_FILE") ($(du -h "$DB_FILE" | cut -f1))"

# 2) Uploads, weekly on Sunday (or when none exists yet)
if [ "$(date +%u)" = "7" ] || ! ls "$UP_DIR"/*.tar.gz >/dev/null 2>&1; then
  UP_FILE="$UP_DIR/rec_uploads_$STAMP.tar.gz"
  tar -czf "$UP_FILE" -C "$BASE" uploads || fail "uploads backup failed"
  log "uploads OK: $(basename "$UP_FILE") ($(du -h "$UP_FILE" | cut -f1))"
fi

# 3) Retention
find "$DB_DIR" -name 'rec_mongo_*.archive.gz' -mtime +14 -delete
find "$UP_DIR" -name 'rec_uploads_*.tar.gz' -mtime +28 -delete
log "backup finished"
