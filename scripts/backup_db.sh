#!/usr/bin/env bash
set -euo pipefail
umask 077

BACKUP_DIR="${HOME}/backups"
BACKUP_KEEP_COUNT="${BACKUP_KEEP_COUNT:-10}"
CONTAINER_NAME="crypto-trading-postgres"
DB_USER="trading_user"
DB_NAME="crypto_trading_bot"

if ! [[ "$BACKUP_KEEP_COUNT" =~ ^[0-9]+$ ]] || (( BACKUP_KEEP_COUNT < 1 )); then
  echo "오류: BACKUP_KEEP_COUNT는 1 이상의 정수여야 합니다." >&2
  exit 1
fi

echo "PostgreSQL DB 백업을 시작합니다."

if [[ "$(docker inspect -f '{{.State.Running}}' "$CONTAINER_NAME" 2>/dev/null || true)" != "true" ]]; then
  echo "오류: PostgreSQL 컨테이너가 실행 중이 아닙니다: ${CONTAINER_NAME}" >&2
  echo "먼저 서버 런타임 상태를 확인하세요: docker compose ps -a" >&2
  exit 1
fi

mkdir -p -- "$BACKUP_DIR"
exec 9>>"$BACKUP_DIR/.crypto_trading_bot_backup.lock"
flock -x 9

# The lock also protects cleanup of temporary files from interrupted runs.
find "$BACKUP_DIR" -maxdepth 1 -type f -name '.crypto_trading_bot_*.sql.part' -delete
TIMESTAMP="$(date +%Y%m%d_%H%M%S)"
TEMP_FILE="$(mktemp --suffix=.sql.part -- "$BACKUP_DIR/.crypto_trading_bot_${TIMESTAMP}_XXXXXXXXXX")"
trap 'rm -f -- "$TEMP_FILE"' EXIT
trap 'exit 129' HUP
trap 'exit 130' INT
trap 'exit 143' TERM

docker exec "$CONTAINER_NAME" pg_dump -U "$DB_USER" "$DB_NAME" > "$TEMP_FILE"
if [[ ! -s "$TEMP_FILE" ]]; then
  echo "오류: PostgreSQL 덤프가 비어 있습니다." >&2
  exit 1
fi

backup_name="${TEMP_FILE##*/}"
backup_name="${backup_name#.}"
backup_name="${backup_name%.part}"
BACKUP_FILE="$BACKUP_DIR/$backup_name"
# Publish the complete file atomically. A pre-existing destination makes ln fail.
ln -T -- "$TEMP_FILE" "$BACKUP_FILE"

mapfile -d '' -t BACKUPS < <(
  find "$BACKUP_DIR" -maxdepth 1 -type f -name 'crypto_trading_bot_*.sql' ! -name "$backup_name" -print0 | sort -zr
)

DELETED_COUNT=0
PREVIOUS_KEEP_COUNT=$((BACKUP_KEEP_COUNT - 1))
if (( ${#BACKUPS[@]} > PREVIOUS_KEEP_COUNT )); then
  for OLD_BACKUP in "${BACKUPS[@]:PREVIOUS_KEEP_COUNT}"; do
    rm -f -- "$OLD_BACKUP"
    ((DELETED_COUNT += 1))
  done
fi

echo "오래된 백업 정리 완료: ${DELETED_COUNT}개 삭제, 최근 ${BACKUP_KEEP_COUNT}개 유지"
echo "DB 백업이 완료되었습니다: ${BACKUP_FILE}"
