// Parte la biblioteca mundial en archivos chicos para que la app descargue solo el género elegido.
// Entrada: el formato de public/data/world.json (ya validado y sin las fichas del blocklist).
// Salida:
//   index    { v, built, source, fam, countries, counts }: lo que la app necesita al abrir
//   genres[] la primera parte de cada género, con sus artistas, subgéneros y lugares renumerados
//            (cada lugar guarda su índice global, para que su clave sea la misma en todos los géneros)
//            y parts: cuántas partes tiene el género en total
//   extra[]  las demás partes de cada género (g/<n>-<i>.json): la app las descarga después, de a una
//   artists  { v, built, g: [[género con más fichas, géneros como bits, "nombre\nnombre…"]] }: para buscar
//            artistas de otros géneros. Agrupados por (género, bits) y en orden alfabético dentro de
//            cada grupo, el archivo pesa casi la mitad y comprime mejor que una fila por artista.
//
// Cada parte lleva hasta `partSize` fichas. Las de Wikidata van primero (tienen ficha completa y
// están revisadas), después las que solo vienen de MusicBrainz.
// Las columnas de las filas y la versión del formato están en src/lib/format.js (las comparte la app).
import { COLS, FORMAT_VERSION, MAX_GENRES } from "../../src/lib/format.js";

export const PART_SIZE = 15000;

export function splitWorld(w, partSize = PART_SIZE) {
  // los géneros de cada artista se guardan como bits en artists.json
  if (w.fam.length > MAX_GENRES) throw new Error(`hay ${w.fam.length} géneros: el máximo es ${MAX_GENRES}`);
  const KINDS = ["songs", "albums", "chans"];
  const counts = w.fam.map(() => ({ songs: 0, albums: 0, chans: 0 }));
  const artGenres = new Map(); // índice global de artista → bits de géneros
  const artCount = new Map(); // índice global de artista → fichas por género
  const subGlobal = new Map(w.subs.map((s, i) => [s, i]));

  // un archivo con sus propias listas de artistas, lugares y subgéneros
  const makeFile = (g, rows) => {
    const artists = [],
      artIdx = new Map(),
      places = [],
      placeIdx = new Map(),
      subs = [],
      subIdx = new Map();
    const art = (i) => {
      if (!artIdx.has(i)) {
        artIdx.set(i, artists.length);
        artists.push(w.artists[i]);
      }
      return artIdx.get(i);
    };
    const place = (i) => {
      if (!placeIdx.has(i)) {
        placeIdx.set(i, places.length);
        places.push([i, ...w.places[i]]); // [índice global, nombre, país, lat, lon]
      }
      return placeIdx.get(i);
    };
    const sub = (i) => {
      if (i < 0) return -1;
      if (!subIdx.has(i)) {
        subIdx.set(i, subs.length);
        subs.push(w.subs[i]);
      }
      return subIdx.get(i);
    };
    const out = { v: FORMAT_VERSION, built: w.built, gen: g, places, artists, subs };
    for (const k of KINDS) {
      const c = COLS[k];
      out[k] = rows[k].map((r) => {
        const x = [...r];
        x[c.art] = art(r[c.art]);
        x[c.place] = place(r[c.place]);
        x[c.sub] = sub(r[c.sub]);
        return x;
      });
    }
    // rama principal de cada subgénero (si la biblioteca la trae); la rama se agrega aunque no tenga fichas propias
    if (Array.isArray(w.subRoot)) {
      for (let j = 0; j < subs.length; j++) {
        const gs = subGlobal.get(subs[j]);
        if (gs >= 0 && w.subRoot[gs] >= 0) sub(w.subRoot[gs]);
      }
      out.subRoot = subs.map((s) => {
        const r = w.subRoot[subGlobal.get(s)];
        return r >= 0 ? subIdx.get(r) : -1;
      });
    }
    return out;
  };

  const extra = [];
  const genres = w.fam.map((_, g) => {
    // fichas del género, primero las de Wikidata (qid no vacío)
    const all = {};
    for (const k of KINDS) {
      const c = COLS[k];
      const rows = w[k].filter((r) => r[c.fam] === g);
      all[k] = [...rows.filter((r) => r[c.qid]), ...rows.filter((r) => !r[c.qid])];
      counts[g][k] = rows.length;
      for (const r of rows) {
        const i = r[c.art];
        artGenres.set(i, (artGenres.get(i) || 0) | (1 << g));
        const n = artCount.get(i) || artCount.set(i, []).get(i);
        n[g] = (n[g] || 0) + 1;
      }
    }
    // partes de hasta partSize fichas: canciones, discos y canales se reparten en proporción
    const total = KINDS.reduce((a, k) => a + all[k].length, 0),
      n = Math.max(1, Math.ceil(total / partSize));
    const files = [];
    for (let p = 0; p < n; p++) {
      const rows = {};
      for (const k of KINDS) {
        const len = all[k].length;
        rows[k] = all[k].slice(Math.round((len * p) / n), Math.round((len * (p + 1)) / n));
      }
      files.push(makeFile(g, rows));
    }
    files[0].parts = n;
    extra[g] = files.slice(1);
    return files[0];
  });
  const index = {
    v: FORMAT_VERSION,
    built: w.built,
    source: w.source,
    fam: w.fam,
    countries: w.countries,
    counts,
  };
  const main = (i) => {
    const c = artCount.get(i);
    let best = 0;
    for (let g = 0; g < c.length; g++) if ((c[g] || 0) > (c[best] || 0)) best = g;
    return best;
  };
  const artists = {
    v: FORMAT_VERSION,
    built: w.built,
    g: groupArtists([...artGenres].map(([i, bits]) => [w.artists[i], bits, main(i)])),
  };
  return { index, genres, extra, artists };
}

// [[nombre, bits, principal]] → [[principal, bits, "nombre\nnombre…"]], grupos y nombres en orden fijo
// (un salto de línea dentro de un nombre se vuelve espacio: es el separador)
export function groupArtists(rows) {
  const by = new Map();
  for (const [name, bits, main] of rows) {
    const k = main + "." + bits;
    if (!by.has(k)) by.set(k, [main, bits, []]);
    by.get(k)[2].push(String(name).replace(/[\r\n]+/g, " "));
  }
  return [...by.values()]
    .sort((a, b) => a[0] - b[0] || a[1] - b[1])
    .map(([main, bits, names]) => [main, bits, names.sort((x, y) => (x < y ? -1 : x > y ? 1 : 0)).join("\n")]);
}
