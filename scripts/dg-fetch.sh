#!/usr/bin/env bash
# Descarga el último volcado mensual de discos de Discogs (discogs_AAAAMMDD_masters.xml.gz, unos 640 MB,
# licencia CC0), comprueba su suma SHA-256 y saca de él los géneros de los artistas de MusicBrainz.
# Uso: bash scripts/dg-fetch.sh [carpeta]   (por defecto data-src; necesita <carpeta>/mb.json y deja <carpeta>/dg.json)
#
# Discogs (detrás de Cloudflare) rechaza con 403 las descargas desde los servidores de GitHub Actions.
# Si la descarga directa falla, se usa la copia que se sube a mano al release "data" una vez al mes
# (ver README, «Géneros de Discogs»): el archivo con su nombre original discogs_AAAAMMDD_masters.xml.gz
# y, si se sube también, discogs_AAAAMMDD_CHECKSUM.txt para comprobarlo. Necesita GH_TOKEN y REPO.
set -euo pipefail
OUT="${1:-data-src}"
BASE="https://data.discogs.com/"
UA="GLOBMUSIC/0.11 (https://github.com/sbalcazar45-code/sebastian-balcazar) data-build"

direct() {
  # el volcado más reciente: se busca en la lista del año actual y, en enero, también en la del anterior
  LATEST=""
  for Y in "$(date -u +%Y)" "$(( $(date -u +%Y) - 1 ))"; do
    LATEST="$(curl -fsS -A "$UA" "$BASE?prefix=data%2F$Y%2F" | grep -o "discogs_[0-9]\{8\}_masters\.xml\.gz" | sort -u | tail -1 || true)"
    [ -n "$LATEST" ] && break
  done
  [ -n "$LATEST" ] || { echo "No se encontró el volcado de Discogs"; return 1; }
  D="${LATEST:8:8}"
  echo "Volcado de Discogs: $D (descarga directa)"
  dl() { curl -fsSL -A "$UA" --retry 3 -o "$2" "$BASE?download=data%2F${D:0:4}%2F$1"; }
  dl "discogs_${D}_CHECKSUM.txt" "$OUT/dg-CHECKSUM.txt" || return 1
  dl "$LATEST" "$OUT/$LATEST" || return 1
}

mirror() {
  # la copia más reciente subida a mano al release "data"
  local assets
  assets="$(gh api "repos/$REPO/releases/tags/data" --jq '.assets[].name')" || return 1
  LATEST="$(grep -o "^discogs_[0-9]\{8\}_masters\.xml\.gz$" <<<"$assets" | sort | tail -1 || true)"
  [ -n "$LATEST" ] || { echo "El release \"data\" no tiene ningún discogs_AAAAMMDD_masters.xml.gz"; return 1; }
  D="${LATEST:8:8}"
  echo "Volcado de Discogs: $D (copia del release \"data\")"
  gh release download data --repo "$REPO" --pattern "$LATEST" --dir "$OUT" --clobber || return 1
  rm -f "$OUT/dg-CHECKSUM.txt"
  if grep -qx "discogs_${D}_CHECKSUM.txt" <<<"$assets"; then
    gh release download data --repo "$REPO" --pattern "discogs_${D}_CHECKSUM.txt" --output "$OUT/dg-CHECKSUM.txt" --clobber
  fi
  local age=$(( ( $(date -u +%s) - $(date -u -d "$D" +%s) ) / 86400 ))
  [ "$age" -le 45 ] || echo "::warning::La copia de Discogs es del $D ($age días): conviene subir la del mes."
}

direct || { echo "La descarga directa de Discogs falló; se usa la copia del release \"data\"."; mirror; }

if [ -s "$OUT/dg-CHECKSUM.txt" ]; then
  WANT="$(awk -v f="$LATEST" '$2 == f || $2 == "*" f {print $1}' "$OUT/dg-CHECKSUM.txt")"
  [ -n "$WANT" ] || { echo "CHECKSUM no trae $LATEST"; exit 1; }
  GOT="$(sha256sum "$OUT/$LATEST" | cut -d' ' -f1)"
  [ "$GOT" = "$WANT" ] || { echo "La suma SHA-256 no coincide: $GOT (esperada $WANT)"; exit 1; }
  echo "Suma SHA-256 correcta"
else
  # sin CHECKSUM: al menos que el archivo comprimido esté completo
  gzip -t "$OUT/$LATEST" || { echo "El archivo $LATEST está dañado o incompleto"; exit 1; }
  echo "Sin CHECKSUM: se comprobó solo que el .gz esté completo"
fi
du -h "$OUT/$LATEST"

node scripts/dg-extract.mjs "$OUT/$LATEST" "$OUT/mb.json" "$OUT/dg.json"
rm -f "$OUT/$LATEST"
