// Reglas compartidas para la biblioteca mundial (public/data/world.json):
// validación antes de publicar y retiro de fichas del blocklist.
// Las columnas de las filas y la versión del formato están en src/lib/format.js.
import { COLS, FORMAT_VERSION } from "../../src/lib/format.js";

// Mínimos razonables: en noviembre de 2026 hay unas 33.000 canciones y 194 países.
// Si Wikidata devuelve algo muy por debajo, es una respuesta incompleta y no se publica.
export const MIN = { songs: 20000, albums: 3000, chans: 15000, countries: 150, places: 5000 };

export function validateWorld(w, min = MIN) {
  const errs = [];
  if (!w || typeof w !== "object") return ["no es un objeto JSON"];
  if (w.v !== FORMAT_VERSION) errs.push("versión de formato desconocida: " + w.v);
  if (!w.built || Number.isNaN(Date.parse(w.built))) errs.push("falta la fecha de armado");
  for (const k of ["fam", "countries", "places", "artists", "subs", "songs", "albums", "chans"])
    if (!Array.isArray(w[k])) errs.push("falta la lista " + k);
  if (errs.length) return errs;
  for (const [k, n] of Object.entries(min)) if (w[k].length < n) errs.push(`${k}: ${w[k].length} (mínimo ${n})`);
  // índices fuera de rango romperían la app en el navegador
  const bad = (rows, i, list) => rows.some((r) => !Number.isInteger(r[i]) || r[i] < 0 || r[i] >= list.length);
  const { songs: S, albums: A, chans: H } = COLS;
  if (bad(w.songs, S.art, w.artists) || bad(w.albums, A.art, w.artists) || bad(w.chans, H.art, w.artists))
    errs.push("hay fichas con un artista inexistente");
  if (bad(w.songs, S.place, w.places) || bad(w.albums, A.place, w.places) || bad(w.chans, H.place, w.places))
    errs.push("hay fichas con un lugar inexistente");
  // subRoot (opcional): rama principal de cada subgénero, índice en subs o -1
  if (
    w.subRoot !== undefined &&
    (!Array.isArray(w.subRoot) ||
      w.subRoot.length !== w.subs.length ||
      w.subRoot.some((r) => !Number.isInteger(r) || r < -1 || r >= w.subs.length))
  )
    errs.push("subRoot no coincide con subs");
  return errs;
}

// Quita las fichas cuyo ID de YouTube (video, lista o canal) o de Wikidata está en el blocklist.
export function applyBlocklist(w, ids) {
  const block = new Set(ids);
  if (!block.size) return { world: w, removed: 0 };
  const keep = (i, j) => (r) => !block.has(r[i]) && !block.has(r[j]);
  const before = w.songs.length + w.albums.length + w.chans.length;
  const world = {
    ...w,
    songs: w.songs.filter(keep(COLS.songs.yt, COLS.songs.qid)),
    albums: w.albums.filter(keep(COLS.albums.pl, COLS.albums.qid)),
    chans: w.chans.filter(keep(COLS.chans.ch, COLS.chans.qid)),
  };
  return { world, removed: before - (world.songs.length + world.albums.length + world.chans.length) };
}
