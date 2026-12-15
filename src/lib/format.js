// Formato de la biblioteca mundial: un solo lugar que define sus columnas y su versión.
// Lo usan quien la escribe (scripts/lib/split.mjs, scripts/lib/world.mjs) y quien la lee (src/main.js).
// Las filas son arreglos por posición para que los archivos pesen poco; nadie debe leerlas con números
// sueltos (x[4]): se usan los nombres de COLS o las funciones de abajo.
//
// Archivos (los escribe scripts/lib/write-data.mjs):
//   world.json    { v, built, source, fam, countries, places, artists, subs, subRoot?, songs, albums, chans }
//   index.json    { v, built, source, fam, countries, counts }
//   g/<n>.json    { v, built, gen, places, artists, subs, subRoot?, songs, albums, chans }
//   artists.json  { v, built, g }  (los nombres agrupados por género principal y bits)

// Subir este número cuando cambie el orden o el significado de alguna columna.
// 2: qid puede venir vacío ("") en canciones y canales que vienen de MusicBrainz.
export const FORMAT_VERSION = 2;

// Columnas de cada fila. En world.json, art/place/sub son índices de las listas globales;
// en los archivos por género, de las listas de ese archivo. sub = -1 si no tiene subgénero.
// qid: código de Wikidata de la ficha (del artista en los canales); "" si viene solo de MusicBrainz.
export const COLS = {
  songs: { yt: 0, title: 1, art: 2, year: 3, place: 4, fam: 5, sub: 6, qid: 7 },
  albums: { pl: 0, title: 1, art: 2, year: 3, place: 4, fam: 5, sub: 6, qid: 7 },
  chans: { ch: 0, art: 1, place: 2, fam: 3, sub: 4, qid: 5 },
  // lugares: en world.json [nombre, país, lat, lon]; en los archivos por género se antepone el índice global
  place: { name: 0, country: 1, lat: 2, lon: 3 },
  genrePlace: { global: 0, name: 1, country: 2, lat: 3, lon: 4 },
  // países (index.json y world.json): [nombre en español, código ISO alfa-3, código numérico]
  country: { name: 0, a3: 1, num: 2 },
  // artistas en la forma anterior de artists.json (a): [nombre, géneros como bits, género con más fichas]
  artist: { name: 0, bits: 1, main: 2 },
};

// Máximo de géneros que caben en los bits de artists.json (enteros de 32 bits con signo).
export const MAX_GENRES = 31;

// Lanza un error si el archivo no es de una versión que esta app sabe leer.
export function checkVersion(file, what = "archivo") {
  if (!file || typeof file !== "object") throw new Error(`${what}: no es un objeto JSON`);
  if (file.v !== FORMAT_VERSION)
    throw new Error(`${what}: versión de formato ${file.v}, se esperaba ${FORMAT_VERSION}`);
  return file;
}

// Lee un archivo por género (g/<n>.json) y devuelve sus filas con nombres en vez de posiciones.
// countries: la lista de index.json. Los lugares llevan la clave "p<índice global>", igual en todos los géneros.
export function decodeGenre(w, countries) {
  checkVersion(w, "género");
  const C = COLS,
    P = C.genrePlace;
  const country = (ci) => (ci >= 0 && countries[ci] ? countries[ci][C.country.name] : "");
  const places = w.places.map((p) => {
    const name = p[P.name],
      cn = country(p[P.country]);
    // whole: el lugar es el país entero (Wikidata no tiene la ciudad del artista)
    return { key: "p" + p[P.global], name, country: cn, lat: p[P.lat], lon: p[P.lon], whole: !!cn && name === cn };
  });
  const sub = (i) => (i >= 0 ? w.subs[i] : null);
  const S = C.songs,
    A = C.albums,
    H = C.chans;
  return {
    places,
    songs: w.songs.map((x) => ({
      yt: x[S.yt],
      title: x[S.title],
      art: w.artists[x[S.art]],
      year: x[S.year],
      place: places[x[S.place]].key,
      sub: sub(x[S.sub]),
      qid: x[S.qid],
    })),
    albums: w.albums.map((x) => ({
      pl: x[A.pl],
      title: x[A.title],
      art: w.artists[x[A.art]],
      year: x[A.year],
      place: places[x[A.place]].key,
      sub: sub(x[A.sub]),
      qid: x[A.qid],
    })),
    chans: w.chans.map((x) => ({
      ch: x[H.ch],
      art: w.artists[x[H.art]],
      place: places[x[H.place]].key,
      sub: sub(x[H.sub]),
      qid: x[H.qid],
    })),
    // rama principal de cada subgénero: nombre del subgénero → nombre de su rama ("" si no tiene)
    subRoot: Array.isArray(w.subRoot)
      ? new Map(w.subs.map((s, i) => [s, w.subRoot[i] >= 0 ? w.subs[w.subRoot[i]] || "" : ""]))
      : null,
  };
}

// Lee artists.json: [{ name, bits, main }]. El archivo agrupa los nombres por (género principal,
// bits): g: [[main, bits, "nombre\nnombre…"]]. También lee la forma anterior (a: una fila por
// artista), por si el navegador todavía tiene guardado un archivo viejo.
export function decodeArtists(j) {
  checkVersion(j, "artistas");
  if (Array.isArray(j.g)) {
    const out = [];
    for (const [main, bits, names] of j.g)
      for (const name of String(names).split("\n")) if (name) out.push({ name, bits, main });
    return out;
  }
  const A = COLS.artist;
  return j.a.map((x) => ({ name: x[A.name], bits: x[A.bits], main: x[A.main] }));
}
