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
docker compose exec -T rec_mongo mongodump --quiet --archive --gzip --db RECDB > "$DB_FILE" \
  || fail "mongodump failed"
[ -s "$DB_FILE" ] || fail "database backup is empty"

# Verify the archive is readable (dry-run restore, writes nothing)
docker compose exec -T rec_mongo mongorestore --quiet --dryRun --archive --gzip < "$DB_FILE" \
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
