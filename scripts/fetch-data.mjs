// Prepara public/data/ (la biblioteca partida por género) para el deploy, en segundos.
// 1. Descarga la biblioteca ya armada que publica .github/workflows/data.yml (release "data" del repositorio).
// 2. Si no se puede descargar o no pasa la validación, la arma desde Wikidata (scripts/build-data.mjs, ~25 min).
// 3. Valida el resultado y quita las fichas del blocklist antes de publicarla.
// 4. La escribe completa y partida por género (scripts/lib/write-data.mjs): la app descarga solo el género elegido.
// Si nada de eso funciona, el build falla y Cloudflare mantiene en línea la versión anterior.
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { validateWorld, applyBlocklist } from "./lib/world.mjs";
import { writeLibrary } from "./lib/write-data.mjs";
import { FORMAT_VERSION } from "../src/lib/format.js";

const OUT = "data/world.json"; // lo escribe scripts/build-data.mjs si hay que armarla
// El repositorio: el que indique DATA_REPO, el de la publicación (GitHub Actions) o el de GLOBMUSIC.
const repo = process.env.DATA_REPO || process.env.GITHUB_REPOSITORY || "sbalcazar45-code/sebastian-balcazar";
// Cada versión del formato tiene su archivo: así la app publicada sigue leyendo el suyo mientras
// se prepara uno nuevo (la versión 1 se llamaba world.json).
const url = process.env.DATA_URL || `https://github.com/${repo}/releases/download/data/world-v${FORMAT_VERSION}.json`;

async function download() {
  const r = await fetch(url, { redirect: "follow", signal: AbortSignal.timeout(60000) });
  if (!r.ok) throw new Error("HTTP " + r.status);
  return JSON.parse(await r.text());
}

let world;
try {
  console.log("Descargando la biblioteca mundial:", url);
  world = await download();
  const errs = validateWorld(world);
  if (errs.length) throw new Error("no pasó la validación: " + errs.join("; "));
  console.log(`Descargada: armada el ${world.built}.`);
} catch (e) {
  console.warn("No se pudo usar la biblioteca publicada (" + e.message + "). Se arma desde Wikidata.");
  const run = spawnSync(process.execPath, ["scripts/build-data.mjs"], { stdio: "inherit" });
  if (run.status !== 0) process.exit(run.status || 1);
  world = JSON.parse(readFileSync(OUT, "utf8"));
  const errs = validateWorld(world);
  if (errs.length) {
    console.error("La biblioteca armada desde Wikidata no pasó la validación: " + errs.join("; "));
    process.exit(1);
  }
}

const ids = JSON.parse(readFileSync("public/blocklist.json", "utf8")).ids || [];
const { world: clean, removed } = applyBlocklist(world, ids);
writeLibrary(clean);
console.log(
  `Lista: ${clean.songs.length} canciones, ${clean.albums.length} discos, ${clean.chans.length} canales.` +
    (ids.length ? ` Blocklist: ${ids.length} IDs, ${removed} fichas retiradas.` : ""),
);
