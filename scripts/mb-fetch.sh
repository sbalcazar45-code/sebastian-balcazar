#!/usr/bin/env bash
# Descarga el último volcado de MusicBrainz (mbdump.tar.bz2, unos 7 GB) y saca de él, sin guardarlo,
# solo las tablas que usa scripts/mb-extract.mjs. Comprueba la suma SHA-256 publicada por MusicBrainz.
# Uso: bash scripts/mb-fetch.sh [carpeta]   (por defecto data-src; deja data-src/mb.json)
# Necesita lbzip2 (descomprime con todos los núcleos); si no está, usa bzip2.
set -euo pipefail
OUT="${1:-data-src}"
BASE="https://data.metabrainz.org/pub/musicbrainz/data/fullexport"
UA="GLOBMUSIC/0.11 (https://github.com/sbalcazar45-code/sebastian-balcazar) data-build"
TABLES=(url l_recording_url l_artist_url l_area_url l_area_area link link_type recording
  track medium release_country release_unknown_country artist_credit_name artist area
  release l_release_group_url)
BZ="$(command -v lbzip2 || command -v bzip2)"

mkdir -p "$OUT"
LATEST="$(curl -fsS -A "$UA" "$BASE/LATEST")"
echo "Volcado de MusicBrainz: $LATEST"
curl -fsS -A "$UA" -o "$OUT/SHA256SUMS" "$BASE/$LATEST/SHA256SUMS"
WANT="$(awk '$2 ~ /^\*?mbdump\.tar\.bz2$/ {print $1}' "$OUT/SHA256SUMS")"
[ -n "$WANT" ] || { echo "SHA256SUMS no trae mbdump.tar.bz2"; exit 1; }

rm -rf "$OUT/mbdump" "$OUT/sum.fifo"
mkfifo "$OUT/sum.fifo"
sha256sum < "$OUT/sum.fifo" | cut -d' ' -f1 > "$OUT/got.sha" &
SUM_PID=$!
curl -fsS -A "$UA" --retry 3 "$BASE/$LATEST/mbdump.tar.bz2" | tee "$OUT/sum.fifo" | "$BZ" -dc \
  | tar -x -C "$OUT" "${TABLES[@]/#/mbdump/}"
wait "$SUM_PID"
rm -f "$OUT/sum.fifo"
GOT="$(cat "$OUT/got.sha")"
[ "$GOT" = "$WANT" ] || { echo "La suma SHA-256 no coincide: $GOT (esperada $WANT)"; exit 1; }
du -sh "$OUT/mbdump"

node scripts/mb-extract.mjs "$OUT/mbdump" "$OUT/mb.json"
rm -rf "$OUT/mbdump"
