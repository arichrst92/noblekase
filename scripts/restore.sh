#!/usr/bin/env bash
# =====================================
# Noblekase — Restore Script (pasangan scripts/backup.sh)
# Dibuat oleh: PT Solusi Inovasi Bangsa (https://ide.asia)
# =====================================
#
# Mengembalikan database PostgreSQL dan/atau folder uploads dari backup yang
# dibuat scripts/backup.sh (pg_dump -Fc + tar.gz, opsional dienkripsi GPG).
#
# PENGGUNAAN
#   # Lihat daftar backup di R2:
#   scripts/restore.sh --list
#
#   # Restore dari R2 (stempel waktu sesuai nama berkas, mis. 20261127_020000):
#   scripts/restore.sh --from-r2 20261127_020000
#
#   # Restore dari berkas lokal:
#   scripts/restore.sh --db ./db_20261127_020000.dump[.gpg] \
#                      --uploads ./uploads_20261127_020000.tar.gz[.gpg]
#
#   Opsi tambahan:
#     --db-only / --uploads-only   restore sebagian saja
#     --target-db NAMA             restore ke database LAIN (uji restore aman,
#                                  database produksi tidak disentuh)
#     --yes                        lewati konfirmasi (hati-hati)
#
# DESTRUKTIF: restore ke database utama MENGGANTI seluruh isinya. Sebelum itu
# script ini otomatis membuat dump pengaman (pre-restore) di ./backups/.
#
# Requires: docker compose (stack Noblekase), gpg (bila backup terenkripsi),
#           rclone (untuk --list / --from-r2).
# =====================================

set -euo pipefail

PROJECT_DIR="${PROJECT_DIR:-/opt/noblekase}"
RCLONE_REMOTE="${RCLONE_REMOTE:-r2:noblekase-backup}"
GPG_PASSPHRASE="${BACKUP_GPG_PASSPHRASE:-}"
PG_USER="${POSTGRES_USER:-noblekase}"
PG_DB="${POSTGRES_DB:-noblekase}"

DB_FILE=""
UPLOADS_FILE=""
FROM_R2=""
TARGET_DB=""
DO_DB=1
DO_UPLOADS=1
ASSUME_YES=0
WORK="$(mktemp -d /tmp/noblekase-restore.XXXXXX)"
trap 'rm -rf "$WORK"' EXIT

log() { echo "[$(date +'%Y-%m-%d %H:%M:%S')] $*"; }
die() { log "ERROR: $*"; exit 1; }

confirm() {
    [[ $ASSUME_YES -eq 1 ]] && return 0
    read -r -p "$1 Ketik 'RESTORE' untuk lanjut: " ans
    [[ "$ans" == "RESTORE" ]] || die "Dibatalkan."
}

# Dekripsi bila berkas berakhiran .gpg; cetak path hasilnya.
decrypt_if_needed() {
    local f="$1"
    if [[ "$f" == *.gpg ]]; then
        [[ -n "$GPG_PASSPHRASE" ]] || die "Berkas terenkripsi — set BACKUP_GPG_PASSPHRASE."
        local out="$WORK/$(basename "${f%.gpg}")"
        echo "$GPG_PASSPHRASE" | gpg --batch --yes --quiet --passphrase-fd 0 \
            --output "$out" --decrypt "$f"
        echo "$out"
    else
        echo "$f"
    fi
}

while [[ $# -gt 0 ]]; do
    case "$1" in
        --list)
            rclone lsf -R "$RCLONE_REMOTE" | grep -E '(db|uploads)_[0-9_]+' | sort
            exit 0 ;;
        --from-r2) FROM_R2="$2"; shift ;;
        --db) DB_FILE="$2"; shift ;;
        --uploads) UPLOADS_FILE="$2"; shift ;;
        --db-only) DO_UPLOADS=0 ;;
        --uploads-only) DO_DB=0 ;;
        --target-db) TARGET_DB="$2"; shift ;;
        --yes) ASSUME_YES=1 ;;
        -h|--help) sed -n '2,32p' "$0"; exit 0 ;;
        *) die "Opsi tidak dikenal: $1 (lihat --help)" ;;
    esac
    shift
done

cd "$PROJECT_DIR"

# --- Ambil dari R2 bila diminta ---
if [[ -n "$FROM_R2" ]]; then
    [[ "$FROM_R2" =~ ^[0-9]{8}_[0-9]{6}$ ]] || die "Format stempel: YYYYMMDD_HHMMSS"
    dir="${FROM_R2:0:4}/${FROM_R2:4:2}"
    log "Mengunduh backup $FROM_R2 dari $RCLONE_REMOTE/$dir ..."
    rclone copy "$RCLONE_REMOTE/$dir/" "$WORK/dl/" --include "*_${FROM_R2}.*"
    DB_FILE="$(ls "$WORK"/dl/db_"$FROM_R2".dump* 2>/dev/null | head -1 || true)"
    UPLOADS_FILE="$(ls "$WORK"/dl/uploads_"$FROM_R2".tar.gz* 2>/dev/null | head -1 || true)"
fi

[[ $DO_DB -eq 0 ]] && DB_FILE=""
[[ $DO_UPLOADS -eq 0 ]] && UPLOADS_FILE=""
[[ -n "$DB_FILE" || -n "$UPLOADS_FILE" ]] || die "Tidak ada berkas untuk di-restore (cek --db/--uploads/--from-r2)."
[[ -z "$DB_FILE" || -f "$DB_FILE" ]] || die "Berkas DB tidak ditemukan: $DB_FILE"
[[ -z "$UPLOADS_FILE" || -f "$UPLOADS_FILE" ]] || die "Berkas uploads tidak ditemukan: $UPLOADS_FILE"

DEST_DB="${TARGET_DB:-$PG_DB}"
log "Rencana restore:"
[[ -n "$DB_FILE" ]] && log "  database  : $DB_FILE  →  $DEST_DB"
[[ -n "$UPLOADS_FILE" && -z "$TARGET_DB" ]] && log "  uploads   : $UPLOADS_FILE  →  $PROJECT_DIR/uploads"
[[ -n "$UPLOADS_FILE" && -n "$TARGET_DB" ]] && log "  uploads   : DILEWATI (mode uji --target-db tidak menyentuh berkas produksi)"

if [[ -z "$TARGET_DB" ]]; then
    confirm "PERINGATAN: data produksi akan DIGANTI dengan isi backup."
fi

# --- Database ---
if [[ -n "$DB_FILE" ]]; then
    DUMP="$(decrypt_if_needed "$DB_FILE")"
    docker compose up -d postgres >/dev/null

    if [[ -z "$TARGET_DB" ]]; then
        mkdir -p backups
        SAFETY="backups/pre-restore_$(date +%Y%m%d_%H%M%S).dump"
        log "Membuat dump pengaman database saat ini → $SAFETY"
        docker compose exec -T postgres pg_dump -U "$PG_USER" -Fc "$PG_DB" > "$SAFETY"
        log "Menghentikan app agar tidak ada tulisan saat restore..."
        docker compose stop app >/dev/null || true
    else
        log "Membuat database uji '$DEST_DB' (dihapus dulu bila sudah ada)..."
        docker compose exec -T postgres dropdb -U "$PG_USER" --if-exists "$DEST_DB"
        docker compose exec -T postgres createdb -U "$PG_USER" "$DEST_DB"
    fi

    log "Me-restore database..."
    # --clean --if-exists: hapus objek lama sebelum dibuat ulang.
    docker compose exec -T postgres pg_restore -U "$PG_USER" -d "$DEST_DB" \
        --clean --if-exists --no-owner --no-privileges < "$DUMP"

    COUNT=$(docker compose exec -T postgres psql -U "$PG_USER" -d "$DEST_DB" -tAc \
        "SELECT count(*) FROM information_schema.tables WHERE table_schema='public'")
    log "Database selesai: $COUNT tabel di '$DEST_DB'."
fi

# --- Uploads ---
if [[ -n "$UPLOADS_FILE" && -z "$TARGET_DB" ]]; then
    ARCHIVE="$(decrypt_if_needed "$UPLOADS_FILE")"
    if [[ -d uploads ]]; then
        KEEP="uploads.pre-restore_$(date +%Y%m%d_%H%M%S)"
        log "Memindahkan uploads lama → $KEEP (hapus manual bila restore sudah dicek)"
        mv uploads "$KEEP"
    fi
    tar -xzf "$ARCHIVE" -C "$PROJECT_DIR"
    # Container app berjalan sebagai UID 1001 (nextjs).
    chown -R 1001:1001 uploads 2>/dev/null || sudo chown -R 1001:1001 uploads
    log "Uploads selesai: $(find uploads -type f | wc -l) berkas."
fi

if [[ -z "$TARGET_DB" && -n "$DB_FILE" ]]; then
    log "Menyalakan app kembali..."
    docker compose up -d app >/dev/null
fi

log "Restore selesai."
[[ -n "$TARGET_DB" ]] && log "Uji: cek isi '$TARGET_DB', lalu hapus: docker compose exec postgres dropdb -U $PG_USER $TARGET_DB"
exit 0
