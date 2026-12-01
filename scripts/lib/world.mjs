// Reglas compartidas para la biblioteca mundial (public/data/world.json):
// validación antes de publicar y retiro de fichas del blocklist.

// Mínimos razonables: en noviembre de 2026 hay unas 33.000 canciones y 194 países.
// Si Wikidata devuelve algo muy por debajo, es una respuesta incompleta y no se publica.
export const MIN = { songs: 20000, albums: 3000, chans: 15000, countries: 150, places: 5000 };

export function validateWorld(w, min = MIN) {
  const errs = [];
  if (!w || typeof w !== "object") return ["no es un objeto JSON"];
  if (w.v !== 1) errs.push("versión de formato desconocida: " + w.v);
  if (!w.built || Number.isNaN(Date.parse(w.built))) errs.push("falta la fecha de armado");
  for (const k of ["fam", "countries", "places", "artists", "subs", "songs", "albums", "chans"])
    if (!Array.isArray(w[k])) errs.push("falta la lista " + k);
  if (errs.length) return errs;
  for (const [k, n] of Object.entries(min)) if (w[k].length < n) errs.push(`${k}: ${w[k].length} (mínimo ${n})`);
  // índices fuera de rango romperían la app en el navegador
  const bad = (rows, i, list) => rows.some((r) => !Number.isInteger(r[i]) || r[i] < 0 || r[i] >= list.length);
  if (bad(w.songs, 2, w.artists) || bad(w.albums, 2, w.artists) || bad(w.chans, 1, w.artists))
    errs.push("hay fichas con un artista inexistente");
  if (bad(w.songs, 4, w.places) || bad(w.albums, 4, w.places) || bad(w.chans, 2, w.places))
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
// Columnas: songs [yt, …, qid en 7], albums [lista, …, qid en 7], chans [canal, …, qid del artista en 5].
export function applyBlocklist(w, ids) {
  const block = new Set(ids);
  if (!block.size) return { world: w, removed: 0 };
  const keep = (i, j) => (r) => !block.has(r[i]) && !block.has(r[j]);
  const before = w.songs.length + w.albums.length + w.chans.length;
  const world = {
    ...w,
    songs: w.songs.filter(keep(0, 7)),
    albums: w.albums.filter(keep(0, 7)),
    chans: w.chans.filter(keep(0, 5)),
  };
  return { world, removed: before - (world.songs.length + world.albums.length + world.chans.length) };
}
