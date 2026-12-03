// La biblioteca: fichas curadas, sugeridas en este navegador y las de la biblioteca mundial.
// La biblioteca mundial la arma cada semana .github/workflows/data.yml y cada publicación la descarga
// (scripts/fetch-data.mjs). Al abrir se descarga solo data/index.json (países y conteos). Cada género
// se descarga al elegirlo (data/g/<n>.json) y se suma a lo ya descargado. Los archivos los escribe
// scripts/lib/write-data.mjs y sus columnas las lee src/lib/format.js.
//
// Las variables exportadas con let (DATA, INDEX, ARTS…) solo se reasignan aquí; los demás módulos
// las leen y siempre ven el valor actual.
import { CITIES, NUM2ES, ACT_A3 } from "../data/places.js";
import { GEN } from "../data/genres.js";
import { CURATED } from "../data/curated.js";
import { subsByLength } from "../lib/search.js";
import { store, norm, normA, fmtN } from "../lib/util.js";
import { isNotMusic } from "../lib/subgenres.js";
import { checkVersion, decodeGenre, decodeArtists, COLS } from "../lib/format.js";
import { $ } from "./core.js";
import { fillCountries } from "./filters.js";
import { render } from "./list.js";
import { drawStart } from "./start.js";

export const links = store.get("gm2-links", {}),
  extra = store.get("gm2-extra", []);
export let DATA = [],
  IDX = new Map(),
  dataVer = 0, // cambia cada vez que se arma DATA: invalida el árbol de subgéneros
  INDEX = null, // data/index.json: países y conteos por género
  ARTS = null, // data/artists.json: [nombre, nombre normalizado, géneros en bits, género principal], para el buscador
  SUBIDX = new Map(), // subgénero (o "#" + género) → sus fichas, para las conexiones entre países
  subsByLen = subsByLength(GEN), // vocabulario del buscador
  cityByLen = Object.entries(CITIES).sort((a, b) => b[1][0].length - a[1][0].length);
export const SUBROOT = new Map(), // subgénero → su rama principal según Wikidata (world.subRoot), si la biblioteca la trae
  GLOAD = new Map(), // género → promesa de su descarga
  LOADED = new Set(); // géneros ya descargados (o que fallaron)
let WORLD = [],
  CHBY = new Map(), // artista normalizado → su canal oficial
  BLOCK = new Set(),
  indexP = null,
  artsP = null,
  pillT = 0;
const CURWD = new Map(), // video de YouTube → código de Wikidata, para dar ficha completa a las curadas
  WORLDG = []; // fichas de cada género ya descargado

export const byId = (id) => IDX.get(id);

/* fichas curadas cuyo video no era del artista ni de su sello: no se reproduce ese video */
const blocked = (d) =>
  BLOCK.size && (BLOCK.has(d.yt) || BLOCK.has(d.pl) || BLOCK.has(d.ch) || BLOCK.has(d.wd) || BLOCK.has(d.id));
export const build = () => {
  DATA = CURATED.map((c) => ({
    id: c.id,
    art: c.art,
    obra: c.obra,
    year: c.year,
    city: c.city,
    gen: c.gen,
    sub: c.sub,
    esc: c.esc,
    approx: !!c.approx,
    pend: false,
    ...(c.unofficial
      ? CHBY.get(normA(c.art))
        ? { ch: CHBY.get(normA(c.art)), song: c.art }
        : { yt: null, song: c.obra }
      : { yt: c.yt, song: c.song }),
    ...(c.yt && CURWD.get(c.yt) ? { wdx: CURWD.get(c.yt), wdk: "obra" } : c.wd ? { wdx: c.wd, wdk: c.wdk } : {}),
    cur: true,
  }))
    .concat(extra.filter((e) => CITIES[e.city] && GEN[e.gen]).map((e) => ({ ...e, pend: true })))
    .concat(WORLD)
    .filter((d) => !blocked(d));
  IDX = new Map(DATA.map((d) => [d.id, d]));
  dataVer++;
};
build();

export function refreshIndexes() {
  SUBIDX = new Map();
  for (const d of DATA) {
    for (const k of [d.sub, "#" + d.gen]) {
      if (!SUBIDX.has(k)) SUBIDX.set(k, []);
      SUBIDX.get(k).push(d);
    }
  }
  subsByLen = subsByLength(GEN);
  cityByLen = Object.entries(CITIES)
    .filter(([k, c]) => c[0] !== c[1])
    .sort((a, b) => (b[0][0] !== "p") - (a[0][0] !== "p") || b[1][0].length - a[1][0].length);
}

export const worldTotal = () => (INDEX ? INDEX.counts.reduce((a, c) => a + c.songs + c.albums + c.chans, 0) : 0);
export const drawStats = () => {
  $("stats").innerHTML = INDEX
    ? `<b>${fmtN(worldTotal())}</b> canciones, discos y canales de <b>${INDEX.countries.length}</b> países. Versión beta 0.13. Biblioteca mundial: Wikidata (CC0), actualizada el ${new Date(INDEX.built).toLocaleDateString("es-CL")}. Imágenes de la Tierra: NASA Earth Observatory`
    : `<b>${fmtN(DATA.length)}</b> canciones curadas. Versión beta 0.13. Imágenes de la Tierra: NASA Earth Observatory`;
};

const getJSON = (u) =>
  fetch(u).then((r) => {
    if (!r.ok) throw new Error(r.status);
    return r.json();
  });
const pill = (txt, ms) => {
  clearTimeout(pillT);
  $("loadTxt").textContent = txt;
  $("loadPill").hidden = false;
  if (ms) pillT = setTimeout(() => ($("loadPill").hidden = true), ms);
};

// descarga data/index.json; se llama una vez al abrir, antes del primer render
export function loadIndex() {
  indexP = getJSON("data/index.json")
    .then((ix) => {
      INDEX = checkVersion(ix, "índice");
      const K = COLS.country;
      for (const c of ix.countries) {
        const n = c[K.name],
          a3 = c[K.a3],
          num = c[K.num];
        if (num) NUM2ES[num] = n;
        if (a3 && !ACT_A3[n]) ACT_A3[n] = a3;
      }
      drawStats();
      if ($("start").open) drawStart();
      if (!GLOAD.size || LOADED.size)
        pill(`Biblioteca mundial: ${fmtN(worldTotal())} temas de ${ix.countries.length} países`, 6000);
      return ix;
    })
    .catch(() => {
      pill("Por ahora suenan las 75 canciones curadas: la biblioteca mundial no respondió.", 9000);
      return null;
    });
}

export function ensureGenre(g) {
  if (g < 0) return Promise.resolve();
  if (GLOAD.has(g)) return GLOAD.get(g);
  pill(`Cargando ${GEN[g].n}…`);
  const p = Promise.all([indexP, getJSON(`data/g/${g}.json`)])
    .then(([ix, w]) => {
      if (!ix) throw new Error("sin índice");
      mergeGenre(g, w, ix);
      pill(`${GEN[g].n}: ${fmtN(WORLDG[g].length)} temas de la biblioteca mundial`, 4000);
    })
    .catch(() => pill(`No pudimos cargar ${GEN[g].n}: por ahora suenan solo las fichas curadas.`, 9000))
    .finally(() => LOADED.add(g));
  GLOAD.set(g, p);
  return p;
}

// Las columnas del archivo las lee src/lib/format.js (decodeGenre); aquí solo se arman las fichas de la app.
function mergeGenre(g, w, ix) {
  const lib = decodeGenre(w, ix.countries);
  // cada lugar guarda su índice global: la clave es la misma en todos los géneros
  // 5.º dato: 1 si el lugar es el país entero (Wikidata no tiene la ciudad del artista)
  for (const p of lib.places) CITIES[p.key] = [p.name, p.country, p.lat, p.lon, p.whole ? 1 : 0];
  const have = new Set(DATA.map((d) => d.yt).filter(Boolean)),
    subOf = (s) => (s !== null && !isNotMusic(s) ? s : GEN[g].n),
    out = [];
  for (const x of lib.songs) {
    if (have.has(x.yt)) {
      CURWD.set(x.yt, x.qid);
      continue;
    }
    out.push({
      id: x.qid,
      art: x.art,
      obra: x.title,
      song: x.title,
      year: x.year,
      city: x.place,
      gen: g,
      sub: subOf(x.sub),
      esc: "",
      yt: x.yt,
      wd: x.qid,
    });
  }
  for (const x of lib.albums)
    out.push({
      id: "a" + x.qid,
      art: x.art,
      obra: x.title,
      song: x.title,
      year: x.year,
      city: x.place,
      gen: g,
      sub: subOf(x.sub),
      esc: "",
      pl: x.pl,
      wd: x.qid,
    });
  for (const x of lib.chans) {
    out.push({
      id: "c" + x.qid,
      art: x.art,
      obra: x.art,
      song: x.art,
      year: 0,
      city: x.place,
      gen: g,
      sub: subOf(x.sub),
      esc: "",
      ch: x.ch,
      wd: x.qid,
    });
    CHBY.set(normA(x.art), x.ch);
  }
  if (lib.subRoot) for (const [s, r] of lib.subRoot) SUBROOT.set(s, r);
  WORLDG[g] = out;
  WORLD = WORLDG.flat();
  build();
  // los subgéneros más usados del género se suman al vocabulario del buscador
  const cnt = new Map();
  for (const d of out) if (d.sub !== GEN[g].n) cnt.set(d.sub, (cnt.get(d.sub) || 0) + 1);
  const mine = [...cnt]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 14)
    .map(([k]) => k);
  GEN[g].s = [...new Set([...GEN[g].s, ...mine])];
  refreshIndexes();
  fillCountries();
  drawStats();
  render();
  if ($("start").open) drawStart();
}

// artistas de toda la biblioteca, para el buscador: se descarga la primera vez que se usa.
// onLoad se llama cuando llegan (el buscador vuelve a dibujar sus sugerencias).
export function loadArtists(onLoad) {
  if (!artsP)
    artsP = getJSON("data/artists.json")
      .then((j) => {
        ARTS = decodeArtists(j).map((a) => [a.name, norm(a.name), a.bits, a.main]);
        onLoad?.();
      })
      .catch(() => (artsP = null));
  return artsP;
}

// fichas retiradas tras un reclamo (public/blocklist.json): desaparecen del mapa
export function loadBlocklist() {
  fetch("blocklist.json", { cache: "no-cache" })
    .then((r) => (r.ok ? r.json() : null))
    .then((b) => {
      if (b && b.ids && b.ids.length) {
        BLOCK = new Set(b.ids);
        build();
        refreshIndexes();
        render();
      }
    })
    .catch(() => {});
}
