// Parte la biblioteca mundial en archivos chicos para que la app descargue solo el género elegido.
// Entrada: el formato de public/data/world.json (ya validado y sin las fichas del blocklist).
// Salida:
//   index    { v, built, source, fam, countries, counts }: lo que la app necesita al abrir
//   genres[] un archivo por género, con sus artistas, subgéneros y lugares renumerados
//            (cada lugar guarda su índice global, para que su clave sea la misma en todos los géneros)
//   artists  { v, built, a: [[nombre, géneros como bits, género con más fichas]] }: para buscar artistas de otros géneros
//
// Columnas de las filas (iguales en world.json y en los archivos por género):
//   songs  [yt, título, artista, año, lugar, familia, subgénero, qid]
//   albums [lista, título, artista, año, lugar, familia, subgénero, qid]
//   chans  [canal, artista, lugar, familia, subgénero, qid del artista]

const COLS = {
  songs: { art: 2, place: 4, fam: 5, sub: 6 },
  albums: { art: 2, place: 4, fam: 5, sub: 6 },
  chans: { art: 1, place: 2, fam: 3, sub: 4 },
};

export function splitWorld(w) {
  const counts = w.fam.map(() => ({ songs: 0, albums: 0, chans: 0 }));
  const artGenres = new Map(); // índice global de artista → bits de géneros
  const artCount = new Map(); // índice global de artista → fichas por género
  const genres = w.fam.map((_, g) => {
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
      artGenres.set(i, (artGenres.get(i) || 0) | (1 << g));
      const c = artCount.get(i) || artCount.set(i, []).get(i);
      c[g] = (c[g] || 0) + 1;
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
    const out = { v: 1, built: w.built, gen: g, places, artists, subs };
    for (const k of ["songs", "albums", "chans"]) {
      const c = COLS[k];
      out[k] = w[k]
        .filter((r) => r[c.fam] === g)
        .map((r) => {
          const x = [...r];
          x[c.art] = art(r[c.art]);
          x[c.place] = place(r[c.place]);
          x[c.sub] = sub(r[c.sub]);
          return x;
        });
      counts[g][k] = out[k].length;
    }
    // rama principal de cada subgénero (si la biblioteca la trae); la rama se agrega aunque no tenga fichas propias
    if (Array.isArray(w.subRoot)) {
      for (let j = 0; j < subs.length; j++) {
        const gs = w.subs.indexOf(subs[j]);
        if (gs >= 0 && w.subRoot[gs] >= 0) sub(w.subRoot[gs]);
      }
      out.subRoot = subs.map((s) => {
        const r = w.subRoot[w.subs.indexOf(s)];
        return r >= 0 ? subIdx.get(r) : -1;
      });
    }
    return out;
  });
  const index = {
    v: 1,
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
  const artists = { v: 1, built: w.built, a: [...artGenres].map(([i, bits]) => [w.artists[i], bits, main(i)]) };
  return { index, genres, artists };
}
