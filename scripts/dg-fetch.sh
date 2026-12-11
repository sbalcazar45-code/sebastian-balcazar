#!/usr/bin/env bash
# Descarga el último volcado mensual de discos de Discogs (discogs_AAAAMMDD_masters.xml.gz, unos 640 MB,
# licencia CC0), comprueba su suma SHA-256 y saca de él los géneros de los artistas de MusicBrainz.
# Uso: bash scripts/dg-fetch.sh [carpeta]   (por defecto data-src; necesita <carpeta>/mb.json y deja <carpeta>/dg.json)
set -euo pipefail
OUT="${1:-data-src}"
BASE="https://data.discogs.com/"
UA="GLOBMUSIC/0.11 (https://github.com/sbalcazar45-code/sebastian-balcazar) data-build"

# el volcado más reciente: se busca en la lista del año actual y, en enero, también en la del anterior
LATEST=""
for Y in "$(date -u +%Y)" "$(( $(date -u +%Y) - 1 ))"; do
  LATEST="$(curl -fsS -A "$UA" "$BASE?prefix=data%2F$Y%2F" | grep -o "discogs_[0-9]\{8\}_masters\.xml\.gz" | sort -u | tail -1 || true)"
  [ -n "$LATEST" ] && break
done
[ -n "$LATEST" ] || { echo "No se encontró el volcado de Discogs"; exit 1; }
D="${LATEST:8:8}"
echo "Volcado de Discogs: $D"
dl() { curl -fsSL -A "$UA" --retry 3 -o "$2" "$BASE?download=data%2F${D:0:4}%2F$1"; }
dl "discogs_${D}_CHECKSUM.txt" "$OUT/dg-CHECKSUM.txt"
WANT="$(awk -v f="$LATEST" '$2 == f || $2 == "*" f {print $1}' "$OUT/dg-CHECKSUM.txt")"
[ -n "$WANT" ] || { echo "CHECKSUM no trae $LATEST"; exit 1; }
dl "$LATEST" "$OUT/$LATEST"
GOT="$(sha256sum "$OUT/$LATEST" | cut -d' ' -f1)"
[ "$GOT" = "$WANT" ] || { echo "La suma SHA-256 no coincide: $GOT (esperada $WANT)"; exit 1; }
du -h "$OUT/$LATEST"

node scripts/dg-extract.mjs "$OUT/$LATEST" "$OUT/mb.json" "$OUT/dg.json"
rm -f "$OUT/$LATEST"
