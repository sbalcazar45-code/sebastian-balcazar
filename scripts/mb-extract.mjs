// Saca del volcado de MusicBrainz (CC0) las grabaciones con video de YouTube y los canales oficiales
// de artistas, con el artista, su lugar y sus códigos de Wikidata y Discogs. build-data.mjs las suma a la biblioteca.
//
// Uso: node scripts/mb-extract.mjs <carpeta mbdump> <salida.json>
// La carpeta trae las tablas del volcado (mbdump.tar.bz2 de data.metabrainz.org) ya extraídas:
//   url l_recording_url l_artist_url l_area_url l_area_area link link_type recording
//   track medium release_country release_unknown_country artist_credit_name artist area
// En GitHub Actions las extrae scripts/mb-fetch.sh sin guardar el archivo de 7 GB.
//
// Las tablas vienen en el formato de COPY de PostgreSQL: columnas separadas por tabulación,
// \N para vacío y barras invertidas para escapar tabulaciones y saltos de línea.
// Columnas según admin/sql/CreateTables.sql del servidor de MusicBrainz.
import { createReadStream, existsSync, writeFileSync } from "node:fs";
import { StringDecoder } from "node:string_decoder";
import { join } from "node:path";

const [dir, outFile] = process.argv.slice(2);
if (!dir || !outFile) {
  console.error("Uso: node scripts/mb-extract.mjs <carpeta mbdump> <salida.json>");
  process.exit(2);
}
const t0 = Date.now();
// copia propia del texto: un pedazo de una línea mantiene viva en memoria la línea entera
const own = (s) => Buffer.from(s).toString();
const unesc = (s) =>
  s === "\\N" ? null : own(s.replace(/\\(.)/g, (_, c) => ({ t: "\t", n: "\n", r: "\r", "\\": "\\" })[c] ?? c));

// recorre una tabla fila por fila; lee el siguiente bloque del archivo solo cuando terminó el anterior
async function each(table, fn) {
  const f = join(dir, table);
  if (!existsSync(f)) throw new Error("falta la tabla " + table);
  const dec = new StringDecoder("utf8");
  let n = 0,
    rest = "";
  for await (const chunk of createReadStream(f, { highWaterMark: 1 << 22 })) {
    const lines = (rest + dec.write(chunk)).split("\n");
    rest = lines.pop();
    for (const line of lines) {
      n++;
      fn(line.split("\t"));
    }
  }
  if ((rest += dec.end())) {
    n++;
    fn(rest.split("\t"));
  }
  const mb = Math.round(process.memoryUsage().heapUsed / 1e6);
  console.log(`${table}: ${n} filas (${Math.round((Date.now() - t0) / 1000)} s, ${mb} MB)`);
}

// 1. URLs que sirven: videos y canales de YouTube, y páginas de Wikidata
const YT =
  /^https?:\/\/(?:www\.|m\.|music\.)?youtube\.com\/watch\?(?:.*&)?v=([\w-]{11})(?:[&#]|$)|^https?:\/\/youtu\.be\/([\w-]{11})(?:[?#]|$)/;
const CH = /^https?:\/\/(?:www\.)?youtube\.com\/channel\/(UC[\w-]{22})\/?$/;
const WD = /^https?:\/\/www\.wikidata\.org\/wiki\/(Q\d+)$/;
const DG = /^https?:\/\/(?:www\.)?discogs\.com\/artist\/(\d+)(?:[-/?#]|$)/;
const urlYt = new Map(),
  urlCh = new Map(),
  urlWd = new Map(),
  urlDg = new Map();
await each("url", (c) => {
  const u = c[2];
  let m;
  if (u.includes("youtu")) {
    if ((m = u.match(YT))) urlYt.set(+c[0], own(m[1] || m[2]));
    else if ((m = u.match(CH))) urlCh.set(+c[0], own(m[1]));
  } else if (u.includes("wikidata.org") && (m = u.match(WD))) urlWd.set(+c[0], own(m[1]));
  else if (u.includes("discogs.com") && (m = u.match(DG))) urlDg.set(+c[0], +m[1]);
});
console.log(`videos ${urlYt.size}, canales ${urlCh.size}, Wikidata ${urlWd.size}, Discogs ${urlDg.size}`);

// 2. qué grabación lleva cada video, y qué artista y área tienen Wikidata o canal
const recYt = new Map(); // grabación → video
await each("l_recording_url", (c) => {
  const yt = urlYt.get(+c[3]);
  if (yt && !recYt.has(+c[2])) recYt.set(+c[2], yt);
});
const artWd = new Map(),
  artCh = new Map(),
  artDg = new Map(); // artista → su código de Discogs, para sumar su género (scripts/dg-extract.mjs)
await each("l_artist_url", (c) => {
  const u = +c[3],
    a = +c[2];
  if (urlWd.has(u)) artWd.set(a, urlWd.get(u));
  else if (urlCh.has(u) && !artCh.has(a)) artCh.set(a, urlCh.get(u));
  else if (urlDg.has(u) && !artDg.has(a)) artDg.set(a, urlDg.get(u));
});
const areaWd = new Map();
await each("l_area_url", (c) => {
  const q = urlWd.get(+c[3]);
  if (q) areaWd.set(+c[2], q);
});
urlYt.clear();
urlCh.clear();
urlWd.clear();
urlDg.clear();

// 3. «parte de» entre áreas (barrio → ciudad → región → país)
let partOf = -1;
await each("link_type", (c) => {
  if (c[4] === "area" && c[5] === "area" && c[6] === "part of") partOf = +c[0];
});
const partLinks = new Set();
await each("link", (c) => {
  if (+c[1] === partOf) partLinks.add(+c[0]);
});
const areaParent = new Map();
await each("l_area_area", (c) => {
  if (partLinks.has(+c[1]) && !areaParent.has(+c[3])) areaParent.set(+c[3], +c[2]);
});

// 4. título y artista de cada grabación, y su primer año de publicación
const rec = new Map(); // grabación → [título, crédito]
await each("recording", (c) => {
  const id = +c[0];
  if (recYt.has(id)) rec.set(id, [unesc(c[2]), +c[3]]);
});
// año: el de la primera publicación que trae la grabación (pista → disco → publicación con fecha)
const relYear = new Map(); // publicación → año más antiguo
const addRel = (rel, y) => {
  if (y !== "\\N" && (!relYear.has(+rel) || +y < relYear.get(+rel))) relYear.set(+rel, +y);
};
await each("release_country", (c) => addRel(c[0], c[2]));
await each("release_unknown_country", (c) => addRel(c[0], c[1]));
const mediumRecs = new Map(); // disco → grabaciones con video
await each("track", (c) => {
  const r = +c[2];
  if (!rec.has(r)) return;
  const m = +c[3];
  const l = mediumRecs.get(m);
  if (l) l.push(r);
  else mediumRecs.set(m, [r]);
});
const recYear = new Map();
await each("medium", (c) => {
  const l = mediumRecs.get(+c[0]),
    y = l && relYear.get(+c[1]);
  if (y) for (const r of l) if (!recYear.has(r) || y < recYear.get(r)) recYear.set(r, y);
});
relYear.clear();
mediumRecs.clear();
const credits = new Set([...rec.values()].map((r) => r[1]));
const creditArt = new Map(); // crédito → primer artista
await each("artist_credit_name", (c) => {
  if (c[1] === "0" && credits.has(+c[0])) creditArt.set(+c[0], +c[2]);
});

// 5. artistas: nombre, tipo, área y área de origen
const needArt = new Set([...creditArt.values(), ...artCh.keys()]);
const art = new Map(); // id → [nombre, tipo, área de origen o área]
await each("artist", (c) => {
  const id = +c[0];
  if (!needArt.has(id)) return;
  const area = c[17] !== "\\N" ? +c[17] : c[11] !== "\\N" ? +c[11] : -1; // begin_area, si no area
  art.set(id, [unesc(c[2]), c[10] === "\\N" ? 0 : +c[10], area]);
});

// 6. áreas usadas y las que las contienen
const areaRow = new Map();
await each("area", (c) => areaRow.set(+c[0], [unesc(c[2]), c[3] === "\\N" ? 0 : +c[3]]));

// salida compacta: listas con índices
const artists = [],
  artIdx = new Map(),
  areas = [],
  areaIdx = new Map();
const aI = (id) => {
  if (!areaIdx.has(id)) {
    const r = areaRow.get(id);
    if (!r) return -1;
    areaIdx.set(id, areas.length);
    const row = [r[0], r[1], areaWd.get(id) || null, -1];
    areas.push(row);
    const p = areaParent.get(id);
    row[3] = p !== undefined && p !== id ? aI(p) : -1;
  }
  return areaIdx.get(id);
};
const arI = (id) => {
  if (!artIdx.has(id)) {
    const a = art.get(id);
    if (!a) return -1;
    artIdx.set(id, artists.length);
    artists.push([a[0], artWd.get(id) || null, a[2] >= 0 ? aI(a[2]) : -1, a[1], artDg.get(id) || null]);
  }
  return artIdx.get(id);
};
const recs = [],
  seen = new Set();
for (const [id, [title, credit]] of rec) {
  const yt = recYt.get(id),
    a = creditArt.get(credit);
  if (seen.has(yt) || a === undefined || !title) continue;
  const ai = arI(a);
  if (ai < 0) continue;
  seen.add(yt);
  recs.push([yt, title, ai, recYear.get(id) || 0]);
}
const chans = [];
for (const [a, ch] of artCh) {
  const ai = arI(a);
  if (ai >= 0) chans.push([ch, ai]);
}
const out = {
  built: new Date().toISOString(),
  source: "MusicBrainz (CC0)",
  // artists: [nombre, Wikidata o null, área o -1, tipo, Discogs o null]; areas: [nombre, tipo, Wikidata o null, área que la contiene o -1]
  // recs: [video, título, artista, año o 0]; chans: [canal, artista]
  artists,
  areas,
  recs,
  chans,
};
writeFileSync(outFile, JSON.stringify(out));
const withWd = artists.filter((a) => a[1]).length,
  withDg = artists.filter((a) => a[4]).length,
  withArea = artists.filter((a) => a[2] >= 0).length;
console.log(
  `LISTO en ${Math.round((Date.now() - t0) / 1000)} s: ${recs.length} grabaciones, ${chans.length} canales, ` +
    `${artists.length} artistas (${withWd} con Wikidata, ${withDg} con Discogs, ${withArea} con lugar), ${areas.length} áreas`,
);
