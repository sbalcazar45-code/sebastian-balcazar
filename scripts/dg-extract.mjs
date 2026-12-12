// Saca del volcado de Discogs (CC0) los géneros y estilos de los artistas que trae MusicBrainz.
// build-data.mjs los usa solo cuando Wikidata no sabe el género del artista: así se recuperan
// canciones de MusicBrainz que antes quedaban fuera por no tener género.
//
// Uso: node scripts/dg-extract.mjs <discogs_AAAAMMDD_masters.xml.gz> <mb.json> <salida.json>
// El volcado lo baja scripts/dg-fetch.sh. Cada <master> es un disco con sus artistas principales,
// sus géneros (Rock, Electronic…) y sus estilos (Punk, Techno…). Por artista se cuentan los estilos
// y géneros de todos sus discos y se guardan los más frecuentes. Además se guardan los de cada disco que
// MusicBrainz enlaza a Discogs (mb.json, rgs), para los artistas que no tienen su propio enlace.
import { createReadStream, readFileSync, writeFileSync } from "node:fs";
import { createGunzip } from "node:zlib";
import { StringDecoder } from "node:string_decoder";
import { masterStyles, styleCounts, topStyles } from "./lib/discogs.mjs";

const [dumpFile, mbFile, outFile] = process.argv.slice(2);
if (!dumpFile || !mbFile || !outFile) {
  console.error("Uso: node scripts/dg-extract.mjs <masters.xml.gz> <mb.json> <salida.json>");
  process.exit(2);
}
const t0 = Date.now();
const MB = JSON.parse(readFileSync(mbFile, "utf8"));
const want = new Set(MB.artists.map((a) => a[4]).filter(Boolean));
console.log(`artistas de MusicBrainz con Discogs: ${want.size}`);
const wantM = new Set((MB.rgs || []).map((r) => r[1]).filter(Boolean));
console.log(`discos de MusicBrainz con Discogs: ${wantM.size}`);
const masterOut = {}; // código del disco en Discogs → estilos y género

const counts = new Map(); // artista de Discogs → { s: Map(estilo → discos), g: Map(género → discos) }
const dec = new StringDecoder("utf8");
let rest = "",
  masters = 0,
  next = 500000;
for await (const chunk of createReadStream(dumpFile).pipe(createGunzip())) {
  const parts = (rest + dec.write(chunk)).split("</master>");
  rest = parts.pop();
  for (const m of parts) {
    masters++;
    styleCounts(m, want, counts);
    const ms = wantM.size && masterStyles(m, wantM);
    if (ms) masterOut[ms[0]] = ms[1];
  }
  if (masters >= next) {
    console.log(`discos: ${masters} (${Math.round((Date.now() - t0) / 1000)} s)`);
    next += 500000;
  }
}

const artists = {};
for (const [id, c] of counts) {
  const top = topStyles(c);
  if (top.length) artists[id] = top;
}
writeFileSync(
  outFile,
  JSON.stringify({
    built: new Date().toISOString(),
    source: "Discogs (CC0)",
    dump: dumpFile.match(/discogs_(\d{8})_/)?.[1] || "",
    // artists: { código de Discogs: [estilos y géneros, del más frecuente al menos] }
    artists,
    // masters: { código del disco en Discogs: [estilos y género] }
    masters: masterOut,
  }),
);
console.log(
  `LISTO en ${Math.round((Date.now() - t0) / 1000)} s: ${masters} discos, ` +
    `${Object.keys(artists).length} de ${want.size} artistas y ${Object.keys(masterOut).length} de ${wantM.size} discos con género`,
);
