// GLOBMUSIC: la app (globo, filtros, lista, ficha, reproductor, búsqueda y panel de sonidos).
import * as d3 from "d3";
import * as topojson from "topojson-client";
import TOPO110 from "./data/topo110.json";
import { CITIES, NUM2ES, EN2ES, ACT_A3, ADJ } from "./data/places.js";
import { GEN, DESC, FAMSYN } from "./data/genres.js";
import { LABELS } from "./data/labels.js";
import { CURATED } from "./data/curated.js";
import { Y0, Y1, baseMatch as matchYearsCountry, isFiltered, whyText, orderItems } from "./lib/filters.js";
import { parseQuery, subsByLength } from "./lib/search.js";
import { looseFind } from "./lib/fallback.js";
import { lustros, pickLustro, stepLustro, keyOf, lustroTxt, SF } from "./lib/lustros.js";
import { rank, score, span } from "./lib/rank.js";
import { hifiLinks } from "./lib/hifi.js";
import { OK_HOSTS, store, esc, norm, normA, ini, hash, fmtN, fmtK, ytId } from "./lib/util.js";
import { sunPos } from "./lib/sun.js";
import { createEarth, sunView } from "./globe/earth.js";
import { createStreet } from "./globe/street.js";
import { mercZoom, gmapsUrl } from "./lib/maps.js";
import { okArtist, upcoming } from "./lib/artists.js";
import { searchSongs, previewWindow } from "./lib/youtubeMusicService.js";
import { setupSounds } from "./ui/sounds.js";
import { registerView, closeAll, setupDialogs, setupEscape } from "./ui/views.js";
import { setupMember } from "./ui/member.js";
import { setupTheme } from "./ui/theme.js";
import { setupNews } from "./ui/news.js";
import { buildTree, isNotMusic, nice, slug } from "./lib/subgenres.js";
import { checkVersion, decodeGenre, decodeArtists, COLS } from "./lib/format.js";

const RM = matchMedia("(prefers-reduced-motion: reduce)").matches;
const links = store.get("gm2-links", {}),
  extra = store.get("gm2-extra", []);
let DATA = [],
  WORLD = [],
  IDX = new Map(),
  CHBY = new Map(),
  BLOCK = new Set(),
  dataVer = 0, // cambia cada vez que se arma DATA: invalida el árbol de subgéneros
  CURWD = new Map(), // video de YouTube → código de Wikidata, para dar ficha completa a las curadas
  INDEX = null, // data/index.json: países y conteos por género
  WORLDG = [], // fichas de cada género ya descargado
  GLOAD = new Map(), // género → promesa de su descarga
  LOADED = new Set(), // géneros ya descargados (o que fallaron)
  ARTS = null, // data/artists.json: [nombre, nombre normalizado, géneros en bits], para el buscador
  SUBROOT = new Map(), // subgénero → su rama principal según Wikidata (world.subRoot), si la biblioteca la trae
  IND = [], // artistas de GLOBMUSIC (membresía de artistas), de /api/artistas
  INDDATA = [], // sus canciones como fichas del mapa
  INDCITY = new Set(); // claves de lugar de esos artistas ("ind-<dirección>"): pin destacado
/* fichas curadas cuyo video no era del artista ni de su sello: no se reproduce ese video */
const blocked = (d) =>
  BLOCK.size && (BLOCK.has(d.yt) || BLOCK.has(d.pl) || BLOCK.has(d.ch) || BLOCK.has(d.wd) || BLOCK.has(d.id));
const build = () => {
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
    .concat(INDDATA)
    .concat(WORLD)
    .filter((d) => !blocked(d));
  IDX = new Map(DATA.map((d) => [d.id, d]));
  dataVer++;
};
build();
// Un solo género a la vez: gen es el índice en GEN (-1 = todavía no elegido, se ve la pantalla de inicio)
// y sub el subgénero elegido dentro de él (una rama principal incluye sus ramas hijas).
const state = {
  gen: -1,
  sub: "",
  allSubs: false,
  // lustro del mapa (src/lib/lustros.js): siempre uno, elegido en ensureLustro(); nd = sin fecha
  y0: Y0,
  y1: Y1,
  nd: false,
  lk: "", // lustro pedido (URL, búsqueda, ficha abierta): se respeta si tiene temas
  country: "",
  sort: store.get("gm-sort", "rel"),
  focus: "",
  open: "",
};
const $ = (id) => document.getElementById(id);
const countryOf = (d) => CITIES[d.city][1];
const yearTxt = (d) => (d.year ? (d.approx ? "c. " : "") + d.year : "Sin fecha");
const xtra = (d) =>
  d.ch
    ? "Canal oficial del artista"
    : d.pl
      ? "Disco completo"
      : d.song && d.song !== d.obra
        ? `Del disco ${d.obra}`
        : "";

/* static UI */
let countries = [];
const fillCountries = () => {
  countries = [
    ...new Set(
      Object.values(CITIES)
        .map((c) => c[1])
        .filter(Boolean),
    ),
  ].sort((a, b) => a.localeCompare(b, "es"));
  $("country").innerHTML =
    `<option value="">Todo el mundo</option>` + countries.map((c) => `<option>${esc(c)}</option>`).join("");
  $("country").value = state.country;
  const mc = $("mCountry"),
    prev = mc.value;
  mc.innerHTML =
    `<option value="">Elige tu país</option>` + countries.map((c) => `<option>${esc(c)}</option>`).join("");
  mc.value = prev;
};
fillCountries();
$("sCity").innerHTML = Object.entries(CITIES)
  .map(([k, c]) => `<option value="${k}">${esc(c[0])}, ${esc(c[1])}</option>`)
  .join("");
$("sGen").innerHTML = GEN.map((g, i) => `<option value="${i}">${esc(g.n)}</option>`).join("");
const fillSubs = () => {
  $("sSub").innerHTML = GEN[+$("sGen").value].s.map((s) => `<option>${esc(s)}</option>`).join("");
};
$("sGen").onchange = fillSubs;
fillSubs();
$("sort").value = state.sort;
const worldTotal = () => (INDEX ? INDEX.counts.reduce((a, c) => a + c.songs + c.albums + c.chans, 0) : 0);
const drawStats = () => {
  $("stats").innerHTML = INDEX
    ? `<b>${fmtN(worldTotal())}</b> canciones, discos y canales de <b>${INDEX.countries.length}</b> países. Versión beta 0.13. Biblioteca mundial: ${esc(INDEX.source || "Wikidata (CC0)")}, actualizada el ${new Date(INDEX.built).toLocaleDateString("es-CL")}. Imágenes de la Tierra: NASA Earth Observatory`
    : `<b>${fmtN(DATA.length)}</b> canciones curadas. Versión beta 0.13. Imágenes de la Tierra: NASA Earth Observatory`;
};
drawStats();

/* filtering */
const baseMatch = (d) => matchYearsCountry(d, state, countryOf);
/* subgéneros del género elegido, en ramas (src/lib/subgenres.js) */
let treeCache = { key: "", t: null },
  selCache = { key: "", s: null };
const treeOf = (g) => {
  const key = g + ":" + dataVer;
  if (treeCache.key !== key) {
    const c = new Map();
    for (const d of DATA) if (d.gen === g && d.sub) c.set(d.sub, (c.get(d.sub) || 0) + 1);
    treeCache = { key, t: buildTree(c, g, GEN[g].n, SUBROOT) };
  }
  return treeCache.t;
};
// etiquetas que cubre el subgénero elegido, o null si no hay
const selSubs = () => {
  const key = state.gen + ":" + state.sub + ":" + dataVer;
  if (selCache.key !== key)
    selCache = { key, s: state.gen >= 0 && state.sub ? treeOf(state.gen).members(state.sub) : null };
  return selCache.s;
};
const rootOfSub = (t, s) => (t.roots.includes(s) ? s : t.roots.find((r) => (t.kids.get(r) || []).includes(s)) || "");
const genMatch = (d) => {
  if (state.gen < 0) return true;
  if (d.gen !== state.gen) return false;
  const s = selSubs();
  return !s || s.has(d.sub);
};
const match = (d) => baseMatch(d) && genMatch(d);

/* Época del mapa: un lustro (5 años) a la vez, para no pintar todo el catálogo junto. Los bloques
   van del año más antiguo al más nuevo del género (o de todo el catálogo si no hay género), y sus
   conteos siguen el subgénero y el país elegidos. */
let luItems = { key: "", a: [] },
  luCache = { key: "", b: [] };
const luBlocks = () => {
  const ik = state.gen + ":" + dataVer;
  if (luItems.key !== ik) luItems = { key: ik, a: state.gen < 0 ? DATA : DATA.filter((d) => d.gen === state.gen) };
  const key = ik + ":" + state.sub + ":" + state.country;
  if (luCache.key !== key)
    luCache = {
      key,
      b: lustros(luItems.a, (d) => genMatch(d) && (!state.country || countryOf(d) === state.country)),
    };
  return luCache.b;
};
let luI = -1, // índice del lustro elegido en luBlocks()
  luAuto = true; // nadie eligió lustro todavía: se usa el más poblado del género cuando termine de cargar
// asegura que el lustro elegido exista y tenga temas; si no, el más cercano (o el más poblado)
function ensureLustro() {
  if (state.lk) luAuto = false;
  const b = luBlocks(),
    want = state.lk || (luAuto ? "" : state.nd ? SF : String(state.y0));
  luI = pickLustro(b, want);
  if (luAuto && state.gen >= 0 && LOADED.has(state.gen)) luAuto = false;
  const x = b[luI];
  if (x) {
    state.y0 = x.y0;
    state.y1 = x.y1;
    state.nd = !!x.nd;
  } else {
    // sin temas con estos filtros: un rango vacío, para no pintar todo el catálogo
    state.y0 = 1;
    state.y1 = 0;
    state.nd = false;
  }
  // el pedido se cumple una vez; después manda el lustro elegido
  // (mientras el género termina de descargarse, el pedido espera: puede que ese lustro aún no tenga temas)
  if (state.lk && x && (state.gen < 0 || LOADED.has(state.gen))) state.lk = "";
  syncUrl();
}
// pinta el control de época: texto, barras por lustro, rango por pasos y anterior/siguiente
function drawLustro() {
  const b = luBlocks(),
    x = b[luI],
    max = Math.max(1, ...b.map((y) => y.n));
  $("yrOut").textContent = x ? lustroTxt(x) : "Sin temas";
  $("luN").textContent = x ? `${fmtN(x.n)} ${x.n === 1 ? "tema" : "temas"}` : "";
  $("luBars").innerHTML = b
    .map(
      (y, i) =>
        `<i class="${i === luI ? "on" : y.n ? "" : "z"}" style="height:${y.n ? Math.max(8, Math.round((Math.sqrt(y.n) / Math.sqrt(max)) * 100)) : 4}%"></i>`,
    )
    .join("");
  const r = $("luR");
  r.max = Math.max(0, b.length - 1);
  r.value = Math.max(0, luI);
  r.disabled = b.length < 2;
  r.setAttribute("aria-valuetext", x ? `${lustroTxt(x)}, ${fmtN(x.n)} temas` : "Sin temas");
  $("luPrev").disabled = stepLustro(b, luI, -1) < 0;
  $("luNext").disabled = stepLustro(b, luI, 1) < 0;
  const dated = b.filter((y) => !y.nd);
  $("luA").textContent = dated.length ? dated[0].y0 : "";
  $("luB").textContent = b.length ? (b.at(-1).nd ? "s/f" : b.at(-1).y1) : "";
}
// cambia el lustro (índice en luBlocks) y vuelve a pintar el mapa y la lista
function setLustro(i, keepTimer) {
  const x = luBlocks()[i];
  if (!x) return;
  if (!keepTimer) stopYears();
  state.lk = keyOf(x);
  state.focus = "";
  showList();
  render();
}
const filtered = () => isFiltered(state);
const why = (d) => whyText(d, state);
let rndSeed = Math.random();
const order = (arr) => orderItems(arr, state.sort, countryOf, rndSeed);

// fila de la lista de subgéneros (utilidades sublist y subitem en components.css)
const subHTML = (label, attrs, pressed, n, dis) =>
  `<button class="subitem" type="button" aria-pressed="${pressed}" ${attrs} ${dis ? "disabled" : ""}><span>${esc(label)}</span><small>${n}</small></button>`;
// Clases de Tailwind de los filtros: grupo de subgéneros, su título y la lista.
const FW = {
  subs: "mb-3",
  subsP: "mt-0 mb-1.5 font-mono text-[11px] font-semibold tracking-wider text-dim uppercase",
  chips: "sublist",
};
const SUB_LIM = 12;
const renderChips = () => {
  const g = state.gen;
  if (g < 0) {
    $("genbar").innerHTML = "";
    $("subs").innerHTML = "";
    return;
  }
  const G = GEN[g],
    pool = DATA.filter((d) => d.gen === g && baseMatch(d)),
    t = treeOf(g);
  $("genbar").style.setProperty("--c", G.c);
  $("genbar").innerHTML =
    `<span class="inline-flex items-center gap-2 text-lg font-extrabold"><i class="size-3.5 flex-none rounded-full bg-(--c)"></i>${esc(G.n)} <small class="font-mono text-[13px] font-semibold tracking-tight text-dim">${fmtN(pool.length)}</small></span>` +
    `<button class="linkbtn" type="button" id="changeGen">Cambiar género</button>`;
  const cnt = new Map();
  for (const d of pool) {
    const nd = t.nodeOf.get(d.sub);
    if (nd) cnt.set(nd, (cnt.get(nd) || 0) + 1);
  }
  const n = (nd) => cnt.get(nd) || 0;
  const tot = (r) => n(r) + (t.kids.get(r) || []).reduce((a, k) => a + n(k), 0);
  const chip = (nd, num) =>
    subHTML(nice(nd), `data-s="${esc(nd)}"`, state.sub === nd, fmtN(num), !num && state.sub !== nd);
  const selRoot = state.sub ? rootOfSub(t, state.sub) : "";
  const roots = t.roots.filter((r) => tot(r) || r === selRoot).sort((a, b) => tot(b) - tot(a));
  let shown = state.allSubs ? roots : roots.slice(0, SUB_LIM);
  if (selRoot && !shown.includes(selRoot)) shown = [...shown, selRoot];
  let h = "";
  if (roots.length)
    h += `<div class="${FW.subs}"><p class="${FW.subsP}">Subgéneros de ${esc(G.n)}</p><div class="${FW.chips}" role="group" aria-label="Subgéneros">${shown.map((r) => chip(r, tot(r))).join("")}${
      roots.length > SUB_LIM
        ? `<button class="subitem justify-center text-[13px]! font-semibold! text-neon-ink!" type="button" id="allSubs" aria-expanded="${state.allSubs}">${state.allSubs ? "Ver menos" : `Ver los ${roots.length}`}</button>`
        : ""
    }</div></div>`;
  const kids = selRoot ? (t.kids.get(selRoot) || []).filter((k) => n(k) || k === state.sub) : [];
  if (kids.length)
    h += `<div class="${FW.subs} ml-4"><p class="${FW.subsP}">Ramas de ${esc(nice(selRoot))}</p><div class="${FW.chips}" role="group" aria-label="Ramas de ${esc(nice(selRoot))}">${kids.map((k) => chip(k, n(k))).join("")}</div></div>`;
  // subgénero que llegó por la búsqueda o la URL y no está en el árbol (por ejemplo, uno curado)
  if (state.sub && !selRoot) {
    const s = selSubs();
    h += `<div class="${FW.subs}"><p class="${FW.subsP}">Subgénero elegido</p><div class="${FW.chips}">${chip(state.sub, pool.filter((d) => s.has(d.sub)).length)}</div></div>`;
  }
  $("subs").innerHTML = h;
};
// Clases de Tailwind de la lista y la ficha (tokens en src/styles/theme.css, btn y av en components.css).
// trk, ip, item, it, nowtag y rel también son enganches del JS (markList, clics): no se quitan.
const TW = {
  trk: "trk group flex items-center border-b border-edge pl-3.5 [&.on]:bg-raise",
  ip: "ip grid size-11 flex-none cursor-pointer place-items-center rounded-md bg-(--c) transition hover:brightness-110 group-[.on]:bg-neon group-[.on]:shadow-glow group-[.on]:[&_path]:fill-void [&_.eq_i]:bg-white [&_.eq_i]:shadow-none group-[.on]:[&_.eq_i]:bg-void",
  item: "item grid w-full cursor-pointer grid-cols-[58px_minmax(0,1fr)] gap-3 border-b border-edge py-3 pr-5 pl-5 text-left transition hover:bg-raise",
  itemIn:
    "item grid w-full cursor-pointer grid-cols-[58px_minmax(0,1fr)] gap-3 py-3 pr-5 pl-2 text-left transition hover:bg-raise",
  yr: "font-mono text-[19px] leading-[1.1] font-extrabold tracking-tight tabular-nums",
  it: "it m-0 font-bold",
  is: "m-0 text-sm text-dim",
  gt: "mt-[3px] inline-flex items-center gap-1.5 text-[12.5px] font-semibold",
  dot: "size-[9px] rounded-full bg-(--c)",
  why: "mt-0.5 mb-0 text-[12.5px] text-dim",
  pend: "ml-1.5 inline-block rounded-md border border-neon-ink px-1.5 font-mono text-xs font-semibold text-neon-ink",
  now: "nowtag ml-1.5 inline-block font-mono text-xs font-bold text-pulse",
  more: "mx-5 mt-3.5 mb-5 block min-h-[46px] w-[calc(100%-40px)] cursor-pointer rounded-md border border-edge bg-deep font-bold transition hover:border-neon hover:shadow-glow",
  empty: "px-5 py-7 [&_p]:mt-0 [&_p]:mb-3",
  dl: "mt-0 mb-4 grid grid-cols-[8em_minmax(0,1fr)] gap-x-3 gap-y-1.5 text-[15px] [&_dd]:m-0 [&_dt]:text-dim",
  detload: "m-0 text-sm text-dim",
  rel: "rel mt-4.5 [&>p]:mt-0 [&>p]:mb-1.5 [&>p]:text-sm [&>p]:font-bold",
  src: "mt-2.5 mb-3.5 rounded-md border border-dashed border-edge px-3.5 py-3 text-sm text-dim",
};
// color de género usado como texto: en modo claro se oscurece para leerse sobre fondo blanco
const genText = (c) => `light-dark(color-mix(in oklab, ${c} 66%, #000), ${c})`;
const NOWTAG = `<span class="${TW.now}">Sonando</span>`;
// fila de una canción en la lista de la ficha (relacionadas y conexiones)
const relRow = (x, label, style = "") =>
  `<button class="${TW.item}" type="button" data-id="${x.id}"><span class="${TW.yr}" style="color:${genText(GEN[x.gen].c)}${style}">${label}</span><span><p class="${TW.it}">${esc(x.song || x.obra)}</p><p class="${TW.is}">${esc(x.art)}, ${esc(CITIES[x.city][0])}</p></span></button>`;
let shownObjs = [],
  listLim = 120;
function drawList() {
  const shown = shownObjs,
    rows = shown.slice(0, listLim);
  $("list").innerHTML = shown.length
    ? rows
        .map((d) => {
          const g = GEN[d.gen],
            v = vid(d),
            on = d.id === nowId;
          return `<div class="${TW.trk}${on ? " on" : ""}" data-id="${d.id}" style="--c:${g.c}">${v ? `<button class="${TW.ip}" type="button" data-id="${d.id}" aria-label="Escuchar ${esc(d.song || d.obra)}, de ${esc(d.art)}">${on ? EQ : PLAY}</button>` : ""}<button class="${TW.itemIn}" type="button" data-id="${d.id}"><span class="${TW.yr}" style="color:${genText(g.c)}">${d.year ? (d.approx ? "c." + d.year : d.year) : "s/f"}</span><span><p class="${TW.it}">${esc(d.song || d.obra)}${on ? NOWTAG : ""}${d.pend ? `<span class="${TW.pend}">Pendiente</span>` : ""}${d.ind ? `<span class="${TW.pend}">Artista GLOBMUSIC</span>` : ""}</p><p class="${TW.is}">${esc(d.art)}, ${esc(CITIES[d.city][0])}${xtra(d) ? `. ${esc(xtra(d))}` : ""}</p><span class="${TW.gt}"><i class="${TW.dot}"></i>${esc(d.sub)}</span>${filtered() ? `<p class="${TW.why}">${esc(why(d))}</p>` : ""}</span></button></div>`;
        })
        .join("") +
      (shown.length > listLim
        ? `<button class="${TW.more}" type="button" id="moreRows">Mostrar ${fmtN(Math.min(150, shown.length - listLim))} más, quedan ${fmtN(shown.length - listLim)}</button>`
        : "")
    : `<div class="${TW.empty}"><p><b>No hay fichas para este cruce.</b> Prueba otro lustro, quita un subgénero o elige otro lugar.</p><p>Si conoces música de este lugar y época, súmala.</p><button class="btn" type="button" id="emptySuggest">Sugerir una ficha</button></div>`;
  const es = $("emptySuggest");
  if (es) es.onclick = openSuggest;
  markList();
}
const render = () => {
  if (state.gen >= 0 && !GLOAD.has(state.gen)) ensureGenre(state.gen);
  ensureLustro();
  const all = DATA.filter(match),
    shown = order(state.focus ? all.filter((d) => d.city === state.focus) : all);
  renderChips();
  $("count").textContent = fmtN(shown.length);
  $("countTxt").textContent = shown.length === 1 ? "resultado" : "resultados";
  drawLustro();
  $("focus").hidden = !state.focus;
  if (state.focus) $("focusName").textContent = CITIES[state.focus][0];
  const t = state.gen >= 0 ? treeOf(state.gen) : null;
  const top =
    t && !state.sub
      ? d3
          .rollups(
            all.filter((d) => t.nodeOf.has(d.sub)),
            (v) => v.length,
            (d) => rootOfSub(t, t.nodeOf.get(d.sub)),
          )
          .filter(([r]) => r)
          .sort((a, b) => b[1] - a[1])
          .slice(0, 6)
      : [];
  $("pulse").innerHTML = top.length
    ? `<p class="mt-0 mb-2 font-bold">Subgéneros con más canciones aquí</p><div class="${FW.chips}">${top.map(([sb, n]) => subHTML(nice(sb), `data-ps="${esc(sb)}"`, false, fmtN(n))).join("")}</div>`
    : "";
  lastShown = shown.map((d) => d.id);
  drawPlayAll(shown);
  shownObjs = shown;
  listLim = 120;
  drawList();
  setData(all);
};

/* globe */
const cv = $("cv"),
  ctx = cv.getContext("2d"),
  svg = d3.select("#g");
const proj = d3.geoOrthographic().clipAngle(90).rotate([70.67, 33.45]).precision(0.4);
// la Tierra con imágenes de la NASA (WebGL); sin WebGL queda el globo dibujado de siempre
const earth = createEarth($("earth"), () => paint());
const pathC = d3.geoPath(proj, ctx),
  pathS = d3.geoPath(proj),
  grat = d3.geoGraticule10();
const mk = (t) => {
  const f = topojson.feature(t, t.objects.countries).features;
  return {
    f,
    b: topojson.mesh(t, t.objects.countries, (a, b) => a !== b),
    c: topojson.mesh(t, t.objects.countries, (a, b) => a === b),
  };
};
const LO = mk(TOPO110);
let HI = null;
fetch("countries-50m.json")
  .then((r) => (r.ok ? r.json() : null))
  .then((t) => {
    if (t) {
      HI = mk(t);
      paint();
    }
  })
  .catch(() => {});
// Colores del globo: carbón neutro, líneas blancas tenues y el acento ámbar para lo destacado
// (los de la interfaz están en src/styles/theme.css). Sin halos ni degradados.
const ACC = "245,158,11"; // el acento (--color-neon en oscuro), en rgb
const GC = {
  aura: ["rgba(0,0,0,0)", "rgba(0,0,0,0)"], // sin halo alrededor de la esfera
  sea: ["#18181b", "#18181b", "#18181b"], // océano, plano
  grat: "rgba(255,255,255,.05)", // meridianos y paralelos
  land: ["#27272a", "#26262a", "#29292d", "#252529"], // países, en cuatro tonos
  landOn: "#3b2f1a", // países con música en el filtro actual (acento muy oscuro)
  border: "rgba(255,255,255,.14)", // fronteras
  coastGlow: "rgba(0,0,0,0)", // sin brillo en las costas…
  coast: "rgba(255,255,255,.32)", // …solo un trazo fino
  night: "0,0,0", // sombra de la noche (rgb)
  shine: ["rgba(0,0,0,0)", "rgba(0,0,0,0)", "rgba(0,0,0,0)"], // sin brillo ni borde oscuro
  label: { halo: "rgba(9,9,11,.9)", on: "#fafafa", off: "#a1a1aa" }, // nombres de países
  pin: { hot: `rgb(${ACC})`, base: "#09090b", num: "#09090b" }, // fondo del pin (sonando / normal) y cifra
  sky: ["#09090b", "#09090b"], // fondo del espacio, plano
};
let W = 0,
  H = 0,
  base = 1,
  zoom = 1.3,
  auto = false,
  moving = false,
  activeC = new Set(),
  settle = 0;
const yOff = () => {
  const pl = document.getElementById("player");
  return pl && !pl.hidden && innerWidth > 900 ? Math.round(H * 0.17) : 0;
};
const size = () => {
  const el = $("globe"),
    dpr = Math.min(2, devicePixelRatio || 1);
  W = el.clientWidth;
  H = el.clientHeight;
  cv.width = W * dpr;
  cv.height = H * dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  sky.width = W * dpr;
  sky.height = H * dpr;
  fx.width = W * dpr;
  fx.height = H * dpr;
  earth?.resize(W, H, dpr);
  buildSky();
  svg.attr("viewBox", `0 0 ${W} ${H}`);
  base = Math.min(W, H) * 0.43;
  proj.translate([W / 2, H / 2 - yOff()]).scale(base * zoom);
  paint();
};
function paintGlobe() {
  const [cx, cy] = proj.translate(),
    R = proj.scale(),
    L = moving && !HI ? LO : moving ? LO : HI || LO;
  ctx.clearRect(0, 0, W, H);
  if (earth?.ready) return paintEarth(cx, cy, R, L);
  let g = ctx.createRadialGradient(cx, cy, R * 0.92, cx, cy, R * 1.16);
  g.addColorStop(0, GC.aura[0]);
  g.addColorStop(1, GC.aura[1]);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(cx, cy, R * 1.16, 0, 7);
  ctx.fill();
  g = ctx.createRadialGradient(cx - R * 0.35, cy - R * 0.4, R * 0.05, cx, cy, R);
  g.addColorStop(0, GC.sea[0]);
  g.addColorStop(0.55, GC.sea[1]);
  g.addColorStop(1, GC.sea[2]);
  ctx.fillStyle = g;
  ctx.beginPath();
  pathC({ type: "Sphere" });
  ctx.fill();
  ctx.strokeStyle = GC.grat;
  ctx.lineWidth = 0.7;
  ctx.beginPath();
  pathC(grat);
  ctx.stroke();
  L.f.forEach((f, i) => {
    const es = NUM2ES[f.id] || EN2ES[f.properties.name];
    ctx.fillStyle = es && activeC.has(es) ? GC.landOn : GC.land[i % 4];
    ctx.beginPath();
    pathC(f);
    ctx.fill();
  });
  ctx.strokeStyle = GC.border;
  ctx.lineWidth = 0.6;
  ctx.beginPath();
  pathC(L.b);
  ctx.stroke();
  ctx.strokeStyle = GC.coastGlow;
  ctx.lineWidth = 3;
  ctx.beginPath();
  pathC(L.c);
  ctx.stroke();
  ctx.strokeStyle = GC.coast;
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  pathC(L.c);
  ctx.stroke();
  const sun = sunPos(new Date()),
    anti = [sun[0] + 180, -sun[1]];
  [
    [102, 0.05],
    [98, 0.06],
    [94, 0.08],
    [90, 0.3],
  ].forEach(([r, a]) => {
    ctx.fillStyle = `rgba(${GC.night},${a})`;
    ctx.beginPath();
    pathC(d3.geoCircle().center(anti).radius(r).precision(3)());
    ctx.fill();
  });
  const ctrS = proj.invert([cx, cy]);
  if (ctrS && d3.geoDistance(sun, ctrS) < 1.5) {
    const p = proj(sun),
      sg = ctx.createRadialGradient(p[0], p[1], 0, p[0], p[1], 26);
    sg.addColorStop(0, "rgba(255,236,150,.95)");
    sg.addColorStop(0.25, "rgba(255,214,90,.55)");
    sg.addColorStop(1, "rgba(255,214,90,0)");
    ctx.fillStyle = sg;
    ctx.beginPath();
    ctx.arc(p[0], p[1], 26, 0, 7);
    ctx.fill();
  }
  g = ctx.createRadialGradient(cx - R * 0.3, cy - R * 0.35, R * 0.2, cx, cy, R * 1.02);
  g.addColorStop(0, GC.shine[0]);
  g.addColorStop(0.6, GC.shine[1]);
  g.addColorStop(1, GC.shine[2]);
  ctx.fillStyle = g;
  ctx.beginPath();
  pathC({ type: "Sphere" });
  ctx.fill();
}
/* La Tierra de verdad abajo (WebGL) y encima, como en una pantalla de control, solo líneas de
   luz: meridianos, fronteras, costas y los países con música resaltados con el acento. */
function paintEarth(cx, cy, R, L) {
  earth.draw(cx, cy, R, proj.rotate(), sunView(d3.geoRotation(proj.rotate()), sunPos(new Date())));
  ctx.strokeStyle = "rgba(255,255,255,.06)";
  ctx.lineWidth = 0.6;
  ctx.beginPath();
  pathC(grat);
  ctx.stroke();
  ctx.fillStyle = `rgba(${ACC},.10)`;
  ctx.beginPath();
  for (const f of L.f) {
    const es = NUM2ES[f.id] || EN2ES[f.properties.name];
    if (es && activeC.has(es)) pathC(f);
  }
  ctx.fill();
  ctx.strokeStyle = "rgba(255,255,255,.22)";
  ctx.lineWidth = 0.6;
  ctx.beginPath();
  pathC(L.b);
  ctx.stroke();
  ctx.strokeStyle = "rgba(255,255,255,.16)";
  ctx.lineWidth = 0.7;
  ctx.beginPath();
  pathC(L.c);
  ctx.stroke();
  // anillo de mira alrededor del globo, con marcas cada 10 grados que giran con la longitud
  const rr = R * 1.1,
    turn = -proj.rotate()[0] * (Math.PI / 180);
  ctx.strokeStyle = "rgba(255,255,255,.10)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(cx, cy, rr, 0, 7);
  ctx.stroke();
  ctx.beginPath();
  for (let i = 0; i < 36; i++) {
    const a = turn + (i * Math.PI) / 18,
      l = i % 9 ? 4 : 10;
    ctx.moveTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr);
    ctx.lineTo(cx + Math.cos(a) * (rr + l), cy + Math.sin(a) * (rr + l));
  }
  ctx.stroke();
}
const gRoute = svg.append("g"),
  gConn = svg.append("g"),
  gTrip = svg.append("g"),
  gPins = svg.append("g");
/* sun position for the day and night line */
const sunTick = () => {
  $("sunpill").textContent =
    `Día y noche en tiempo real, ${new Date().toLocaleTimeString("es-CL", { hour: "2-digit", minute: "2-digit" })} en tu hora`;
  paint();
};
setInterval(sunTick, 60000);
/* sky: three depth layers, seeded so it never flickers */
const sky = $("sky"),
  sctx = sky.getContext("2d"),
  fx = $("fx"),
  fctx = fx.getContext("2d");
let skyL = [],
  fxL = null;
const rnd = (() => {
  let s = 20261126;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
})();
const TEMP = ["#d4d4d8", "#e4e4e7", "#ffffff"]; // estrellas en blancos neutros
function buildSky() {
  const dpr = Math.min(2, devicePixelRatio || 1),
    LW = W + 240,
    LH = H + 240;
  skyL = [
    // sin nebulosa de colores ni manchas desenfocadas: solo estrellas sobre fondo plano
    { n: Math.round((LW * LH) / 2600), r: [0.35, 0.8], a: [0.2, 0.55], par: 0.12 },
    { n: Math.round((LW * LH) / 16000), r: [0.8, 1.4], a: [0.45, 0.85], par: 0.3, glow: 1 },
  ].map((L) => {
    const c = document.createElement("canvas");
    c.width = LW * dpr;
    c.height = LH * dpr;
    const x = c.getContext("2d");
    x.scale(dpr, dpr);
    for (let i = 0; i < L.n; i++) {
      const px = rnd() * LW,
        py = rnd() * LH,
        r = L.r[0] + rnd() * (L.r[1] - L.r[0]),
        a = L.a[0] + rnd() * (L.a[1] - L.a[0]),
        col = TEMP[Math.floor(rnd() * TEMP.length)];
      const rr = L.glow ? r * 2.2 : r * 1.6,
        g = x.createRadialGradient(px, py, 0, px, py, rr);
      x.globalAlpha = a;
      g.addColorStop(0, "#fff");
      g.addColorStop(0.35, col);
      g.addColorStop(1, "rgba(0,0,0,0)");
      x.fillStyle = g;
      x.beginPath();
      x.arc(px, py, rr, 0, 7);
      x.fill();
      x.globalAlpha = 1;
    }
    return { c, par: L.par, LW, LH };
  });
  fxL = null; // sin polvo desenfocado en primer plano
}
function paintSky() {
  if (!skyL.length) return;
  const dpr = Math.min(2, devicePixelRatio || 1),
    r = proj.rotate();
  sctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  sctx.clearRect(0, 0, W, H);
  sctx.fillStyle = GC.sky[0];
  sctx.fillRect(0, 0, W, H);
  skyL.forEach((L) => {
    const ox = -((((r[0] * L.par * 3) % L.LW) + L.LW) % L.LW),
      oy = -120 + Math.max(-110, Math.min(110, r[1] * L.par * 2));
    sctx.drawImage(L.c, ox, oy, L.LW, L.LH);
    sctx.drawImage(L.c, ox + L.LW, oy, L.LW, L.LH);
  });
  paintFx(r);
}
function paintFx(r) {
  const dpr = Math.min(2, devicePixelRatio || 1);
  fctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  fctx.clearRect(0, 0, W, H);
  if (fxL) {
    const ox = -((((r[0] * fxL.par * 3) % fxL.LW) + fxL.LW) % fxL.LW),
      oy = -120 + Math.max(-110, Math.min(110, r[1] * fxL.par * 2));
    fctx.drawImage(fxL.c, ox, oy, fxL.LW, fxL.LH);
    fctx.drawImage(fxL.c, ox + fxL.LW, oy, fxL.LW, fxL.LH);
  }
}
/* country labels */
function paintLabels() {
  const [cx, cy] = proj.translate(),
    ctr = proj.invert([cx, cy]);
  if (!ctr) return;
  const names = zoom >= 1.6,
    act = new Set([...activeC].map((c) => ACT_A3[c]));
  const boxes = [];
  const list = [...LABELS].sort((a, b) => act.has(b[0]) - act.has(a[0]) || b[4] - a[4]);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.lineJoin = "round";
  for (const L of list) {
    if (L[0] === "ATA") continue;
    if (d3.geoDistance([L[2], L[3]], ctr) > 1.25) continue;
    if (!act.has(L[0]) && L[4] * zoom * zoom < (names ? 6 : 14)) continue;
    const p = proj([L[2], L[3]]),
      a = act.has(L[0]),
      txt = names ? L[1] : L[0];
    ctx.font = `${a ? 800 : 600} ${names ? 12 : 10.5}px "Space Grotesk Variable", system-ui, sans-serif`;
    const w = ctx.measureText(txt).width + 8,
      h = names ? 16 : 14,
      bx = [p[0] - w / 2, p[1] - h / 2, w, h];
    if (boxes.some((b) => bx[0] < b[0] + b[2] && bx[0] + bx[2] > b[0] && bx[1] < b[1] + b[3] && bx[1] + bx[3] > b[1]))
      continue;
    boxes.push(bx);
    ctx.lineWidth = 3;
    ctx.strokeStyle = GC.label.halo;
    ctx.strokeText(txt, p[0], p[1]);
    ctx.fillStyle = a ? GC.label.on : GC.label.off;
    ctx.fillText(txt, p[0], p[1]);
  }
}
const arc = d3.arc(),
  pie = d3
    .pie()
    .sort(null)
    .value((d) => d[1]);
let cityAgg = [],
  route = [],
  nowId = "",
  nowCity = "",
  lastShown = [];
function setData(all) {
  activeC = new Set(all.map(countryOf));
  cityAgg = d3
    .rollups(
      all,
      (v) => {
        const by = d3
          .rollups(
            v,
            (w) => w.length,
            (d) => d.gen,
          )
          .sort((a, b) => b[1] - a[1]);
        return { n: v.length, by };
      },
      (d) => d.city,
    )
    .map(([k, o]) => ({ k, ...o, ll: [CITIES[k][3], CITIES[k][2]] }));
  if (street.isOpen()) street.setPoints(streetPts());
  route = [];
  if (filtered() && !state.focus && all.length <= 80) {
    const seq = all.filter((d) => d.year).sort((a, b) => a.year - b.year);
    seq.forEach((d) => {
      if (!route.length || route.at(-1).city !== d.city) route.push(d);
    });
    route = route.slice(0, 30);
  }
  const cities = new Set(route.map((d) => d.city));
  $("routePill").hidden = cities.size < 2;
  if (cities.size >= 2)
    $("routeTxt").textContent = `Ruta en el tiempo: ${route[0].year} a ${route.at(-1).year}, ${cities.size} lugares`;
  paint();
}
function paint() {
  paintSky();
  paintGlobe();
  paintLabels();
  paintPins();
}
function paintPins() {
  const ctr = proj.invert(proj.translate());
  if (!ctr) return;
  const segs = [];
  for (let i = 1; i < route.length; i++) segs.push({ k: i, a: route[i - 1], b: route[i] });
  const rs = gRoute.selectAll("path").data(segs, (s) => s.k);
  rs.enter()
    .append("path")
    .attr("class", "route")
    .merge(rs)
    .attr("stroke", (s) => GEN[s.b.gen].c)
    .attr("d", (s) =>
      pathS({
        type: "LineString",
        coordinates: [
          [CITIES[s.a.city][3], CITIES[s.a.city][2]],
          [CITIES[s.b.city][3], CITIES[s.b.city][2]],
        ],
      }),
    );
  rs.exit().remove();
  paintConn();
  const vis = [];
  for (const p of cityAgg) if (d3.geoDistance(p.ll, ctr) < 1.5) vis.push(p);
  if (moving) {
    gPins.attr("display", "none");
    for (const p of vis) {
      const xy = proj(p.ll);
      ctx.fillStyle = GEN[p.by[0][0]].c;
      ctx.beginPath();
      ctx.arc(xy[0], xy[1], 2 + Math.min(5, Math.log2(p.n + 1) * 0.8), 0, 7);
      ctx.fill();
    }
    return;
  }
  gPins.attr("display", null);
  const cell = Math.max(22, 40 - zoom * 3),
    cl = [];
  vis.sort(
    (a, b) => (b.k === nowCity) - (a.k === nowCity) || (b.k === state.focus) - (a.k === state.focus) || b.n - a.n,
  );
  for (const p of vis) {
    const xy = proj(p.ll);
    let c = null;
    for (const q of cl) {
      const dx = q.xy[0] - xy[0],
        dy = q.xy[1] - xy[1];
      if (dx * dx + dy * dy < cell * cell) {
        c = q;
        break;
      }
    }
    if (c) {
      c.n += p.n;
      c.places.push(p.k);
      c.approx = c.approx && !!CITIES[p.k][4];
      c.ind = c.ind || INDCITY.has(p.k);
      for (const [g, n] of p.by) c.g.set(g, (c.g.get(g) || 0) + n);
    } else
      cl.push({
        k: p.k,
        xy,
        ll: p.ll,
        n: p.n,
        places: [p.k],
        g: new Map(p.by),
        approx: !!CITIES[p.k][4],
        ind: INDCITY.has(p.k),
      });
  }
  cl.forEach((c) => {
    c.by = [...c.g].sort((a, b) => b[1] - a[1]);
  });
  const lbl = new Set(
    [...cl]
      .sort((a, b) => b.n - a.n)
      .slice(0, zoom >= 2.4 ? 40 : zoom >= 1.6 ? 18 : 8)
      .map((c) => c.k),
  );
  const hot = (c) => c.places.includes(nowCity);
  const sel = gPins.selectAll("g.pin").data(cl, (c) => c.k);
  const en = sel.enter().append("g").attr("class", "pin").attr("tabindex", 0).attr("role", "button");
  en.append("circle")
    .attr("class", "sonar")
    .style("animation-delay", (c) => -(hash(c.k) % 28) / 10 + "s");
  en.append("circle").attr("class", "bg");
  en.append("g").attr("class", "ring");
  en.append("circle").attr("class", "core").attr("fill", "#fff");
  en.append("text")
    .attr("class", "num")
    .attr("text-anchor", "middle")
    .attr("dy", "0.35em")
    .attr("font-weight", 800)
    .attr("fill", GC.pin.num)
    .style("pointer-events", "none");
  en.append("text").attr("class", "clabel");
  en.on("click", (e, c) => {
    e.stopPropagation();
    pinClick(c);
  }).on("keydown", (e, c) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      pinClick(c);
    }
  });
  const m = en
    .merge(sel)
    .attr("transform", (c) => `translate(${c.xy[0]},${c.xy[1]})`)
    .classed("approx", (c) => c.approx)
    .classed("ind", (c) => c.ind)
    .attr(
      "aria-label",
      (c) =>
        `${CITIES[c.k][0]}${c.places.length > 1 ? ` y ${c.places.length - 1} lugares cercanos` : ""}: ${fmtN(c.n)} canciones${c.ind ? ", con artistas de GLOBMUSIC" : ""}${c.approx ? ". Ubicación aproximada: solo se conoce el país" : ""}`,
    );
  const R = (c) => 7 + Math.log2(c.n + 1) * 2.6;
  m.select(".sonar")
    .attr("r", R)
    .attr("stroke", (c) => GEN[c.by[0][0]].c);
  m.select(".bg")
    .attr("r", (c) => R(c) + (hot(c) ? 7 : 2.5))
    .attr("fill", (c) => (hot(c) ? GC.pin.hot : GC.pin.base))
    .attr("opacity", (c) => (hot(c) ? 0.95 : 0.55));
  m.select(".core")
    .attr("r", (c) => (c.n > 1 ? R(c) * 0.55 : R(c) * 0.32))
    .attr("fill", (c) => (c.ind ? GC.pin.hot : "#fff"));
  m.select(".num")
    .attr("font-size", (c) => (c.n >= 1000 ? 8.5 : 10))
    .text((c) => (c.n > 1 ? fmtK(c.n) : ""));
  m.select(".clabel")
    .attr("x", (c) => R(c) + 6)
    .attr("dy", "0.35em")
    .text((c) =>
      lbl.has(c.k) || c.k === state.focus || hot(c) || c.ind
        ? (c.ind ? "★ " : "") + CITIES[c.k][0] + (c.places.length > 1 ? ` +${c.places.length - 1}` : "")
        : "",
    );
  m.select(".ring").each(function (c) {
    const r = R(c);
    const s = d3
      .select(this)
      .selectAll("path")
      .data(pie(c.by.slice(0, 6)));
    s.enter()
      .append("path")
      .merge(s)
      .attr("fill", (a) => GEN[a.data[0]].c)
      .attr("d", (a) => arc({ innerRadius: r * 0.55, outerRadius: r, startAngle: a.startAngle, endAngle: a.endAngle }));
    s.exit().remove();
  });
  sel.exit().remove();
}
const pinClick = (c) => {
  if (c.places.length === 1 || zoom >= 4.5) pickCity(c.k);
  else {
    stopAll();
    flyTo(c.ll, Math.min(6, Math.max(zoom * 2, 2.4)));
  }
};
let connTo = [];
function paintConn() {
  const s1 = gConn.selectAll("path").data(nowCity ? connTo : [], (d) => d.k);
  s1.enter()
    .append("path")
    .attr("class", "conn")
    .merge(s1)
    .attr("stroke", (d) => GEN[d.g].c)
    .attr("d", (d) => pathS({ type: "LineString", coordinates: [d.a, d.b] }));
  s1.exit().remove();
  const segs = [];
  if (mode === "viaje")
    for (let i = 1; i <= qi && i < queue.length; i++) {
      const a = byId(queue[i - 1]),
        b = byId(queue[i]);
      if (a && b && a.city !== b.city)
        segs.push({
          k: a.id + b.id,
          a: [CITIES[a.city][3], CITIES[a.city][2]],
          b: [CITIES[b.city][3], CITIES[b.city][2]],
        });
    }
  const s2 = gTrip.selectAll("path").data(segs, (d) => d.k);
  s2.enter()
    .append("path")
    .attr("class", "tripl")
    .merge(s2)
    .attr("d", (d) => pathS({ type: "LineString", coordinates: [d.a, d.b] }));
  s2.exit().remove();
}
const ro = new ResizeObserver(() => {
  size();
  street.resize();
});
ro.observe($("globe"));
const motion = () => {
  moving = true;
  clearTimeout(settle);
  settle = setTimeout(() => {
    moving = false;
    paint();
  }, 140);
};
const stopAll = () => {
  auto = false;
  stopTour();
  stopYears();
};
svg.call(
  d3
    .drag()
    .on("start", stopAll)
    .on("drag", (e) => {
      const r = proj.rotate(),
        k = 70 / proj.scale();
      proj.rotate([r[0] + e.dx * k, Math.max(-80, Math.min(80, r[1] - e.dy * k))]);
      motion();
      paint();
    }),
);
svg.on("click", (e) => {
  const ll = proj.invert(d3.pointer(e));
  if (!ll) return;
  const L = HI || LO;
  const f = L.f.find((f) => d3.geoContains(f, ll));
  const es = f && (NUM2ES[f.id] || EN2ES[f.properties.name]);
  if (es && countries.includes(es)) {
    stopAll();
    state.country = state.country === es ? "" : es;
    $("country").value = state.country;
    state.focus = "";
    showList();
    render();
  }
});
/* mapa de calles: pasado el zoom máximo del globo se entra a un mapa real (src/globe/street.js) */
const ZMAX = 6;
const streetPts = () => cityAgg.map((p) => ({ k: p.k, ll: p.ll, n: p.n, c: GEN[p.by[0][0]].c }));
const street = createStreet($("street"), {
  info: (k) => {
    const c = CITIES[k];
    return c && { name: c[0], country: c[1], lat: c[2], lng: c[3], approx: !!c[4] };
  },
  onPick: (k) => pickCity(k),
  onExit: ({ lng, lat, zoom: mz }) => {
    // vuelve al globo mirando el mismo punto, un poco más lejos que el zoom de entrada
    proj.rotate([-lng, -Math.max(-80, Math.min(80, lat))]);
    zoom = Math.max(1, Math.min(ZMAX - 1, (512 * 2 ** mz) / (2 * Math.PI * base)));
    proj.scale(base * zoom);
    $("zst").setAttribute("aria-pressed", "false");
    $("zst").focus({ preventScroll: true });
    paint();
  },
});
// centro de lo que se ve del globo, en [lng, lat]
const viewCenter = () => proj.invert([W / 2, H / 2 - yOff()]) || [-proj.rotate()[0], -proj.rotate()[1]];
const openStreet = (ll = viewCenter(), mz = mercZoom(base * zoom) + 0.6, pick) => {
  stopAll();
  street.setPoints(streetPts());
  $("zst").setAttribute("aria-pressed", "true");
  street.open(ll, mz, { pick });
};
// «Ver calles» de un lugar: la ciudad de cerca; si solo se conoce el país, el país entero
const streetAt = (k) => {
  const c = CITIES[k];
  if (c) openStreet([c[3], c[2]], c[4] ? 5 : 13, k);
};
const setZoom = (z) => {
  if (street.isOpen()) return;
  if (z > ZMAX && zoom >= ZMAX - 1e-6) return openStreet();
  zoom = Math.max(1, Math.min(ZMAX, z));
  proj.scale(base * zoom);
  motion();
  paint();
};
$("zin").onclick = () => {
  auto = false;
  if (street.isOpen()) street.zoomBy(1);
  else setZoom(zoom * 1.5);
};
$("zout").onclick = () => (street.isOpen() ? street.zoomBy(-1) : setZoom(zoom / 1.5));
$("zst").onclick = () => {
  if (street.isOpen()) street.exit();
  else if (state.focus) streetAt(state.focus);
  else openStreet(viewCenter(), Math.max(mercZoom(base * zoom) + 0.6, 5));
};
$("focusStreet").onclick = () => state.focus && streetAt(state.focus);
$("g").addEventListener(
  "wheel",
  (e) => {
    e.preventDefault();
    auto = false;
    setZoom(zoom * (e.deltaY < 0 ? 1.15 : 1 / 1.15));
  },
  { passive: false },
);
d3.timer(() => {
  if (!auto) return;
  const r = proj.rotate();
  proj.rotate([r[0] + 0.06, r[1]]);
  motion();
  paint();
});
const flyTo = (ll, z) => {
  const from = proj.rotate(),
    to = [-ll[0], -ll[1]],
    z0 = zoom,
    z1 = z || zoom;
  if (RM) {
    proj.rotate(to);
    zoom = z1;
    proj.scale(base * zoom);
    paint();
    return;
  }
  const it = d3.interpolate(from, to);
  d3.transition()
    .duration(1000)
    .tween("rot", () => (t) => {
      proj.rotate(it(t));
      zoom = z0 + (z1 - z0) * t;
      proj.scale(base * zoom);
      motion();
      paint();
    });
};
// zoom de antes de elegir un lugar: al soltarlo, el globo vuelve a esa distancia
let preFocusZoom = 0;
const pickCity = (k) => {
  stopAll();
  if (!state.focus) preFocusZoom = zoom;
  state.focus = k;
  state.open = "";
  showList();
  render();
  flyTo([CITIES[k][3], CITIES[k][2]], Math.max(zoom, 2.2));
};
/* reproductor: el reproductor oficial de YouTube, dentro de la app */
const PLAY = `<svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true"><path d="M6 4l10 6-10 6z" fill="#fff"/></svg>`;
const PAUSE = `<svg width="22" height="22" viewBox="0 0 20 20" aria-hidden="true"><path d="M6 4h3v12H6zM11 4h3v12h-3z" fill="#fff"/></svg>`;
const EQ = `<span class="eq" aria-hidden="true"><i></i><i></i><i></i><i></i></span>`;
const BAD = new Set(store.get("gm-bad", []));
const rawVid = (d) =>
  d.ch ? "ch:" + d.ch : d.pl ? "pl:" + d.pl : ytId(links[d.id] || "") || d.yt || ytId(d.url || "") || null;
const vid = (d) => {
  const v = rawVid(d);
  return v && !BAD.has(v) ? v : null;
};
const ytUrl = (d) => {
  const v = rawVid(d) || "";
  return v.startsWith("ch:")
    ? "https://www.youtube.com/channel/" + v.slice(3)
    : v.startsWith("pl:")
      ? "https://www.youtube.com/playlist?list=" + v.slice(3)
      : "https://www.youtube.com/watch?v=" + v;
};
const plOf = (v) => (v.startsWith("ch:") ? "UU" + v.slice(5) : v.startsWith("pl:") ? v.slice(3) : null);
let ytP = null,
  ytReadyP = null,
  ytIsReady = false,
  pend = null,
  queue = [],
  qi = 0,
  pState = -1,
  errT = 0,
  mode = "lista";
const loadYT = () =>
  ytReadyP ||
  (ytReadyP = new Promise((res) => {
    if (window.YT && YT.Player) return res();
    const prev = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      prev && prev();
      res();
    };
    const sc = document.createElement("script");
    sc.src = "https://www.youtube.com/iframe_api";
    sc.onerror = () => showErr("No se pudo cargar el reproductor de YouTube. Revisa tu conexión.");
    document.head.appendChild(sc);
  }));
// No se carga al abrir: el script de YouTube se descarga recién con el primer play (playAt),
// como dice la política de privacidad. Antes de tocar play, Google no recibe nada.
// LIVE: canciones encontradas en YouTube Music con /api/musica; no están en el mapa, solo en el reproductor
const LIVE = new Map();
const byId = (id) => IDX.get(id) || LIVE.get(id);
function drawPlayAll(shown) {
  const n = shown.filter(vid).length,
    b = $("playAll");
  if (!b) return;
  $("paTitle").textContent = state.focus
    ? `Escuchar ${CITIES[state.focus][0]}`
    : filtered()
      ? "Escuchar esta selección"
      : "Escuchar todo el mapa";
  $("paSub").textContent = n
    ? `${fmtN(n)} ${n === 1 ? "canción" : "canciones"}, una tras otra`
    : "No hay canciones para este cruce";
  b.disabled = !n;
}
// Vista previa: 30 s de una canción encontrada en YouTube Music, cerca del coro (previewWindow)
let pvNext = null,
  curWin = null;
function playPreview(id) {
  const d = byId(id);
  if (!d || !vid(d)) return;
  mode = "lista";
  queue = [id];
  qi = 0;
  pvNext = { id, ...previewWindow(d.dur) };
  playAt(0, false);
}
function playQueue(ids, start) {
  mode = "lista";
  queue = ids.filter((id) => {
    const d = byId(id);
    return d && vid(d);
  });
  if (!queue.length) return;
  qi = Math.max(0, queue.indexOf(start));
  playAt(qi, true);
}
// Permiso para cargar YouTube: se pide una vez, antes del primer play (en la UE, cargar un
// reproductor de terceros que guarda datos en el dispositivo requiere consentimiento previo).
const YT_OK = "gm-yt-ok";
let ytAsk = null;
function askYouTube() {
  if (store.get(YT_OK, 0)) return Promise.resolve(true);
  if (ytAsk) return ytAsk;
  ytAsk = new Promise((res) => {
    const dlg = $("ytok");
    const done = (ok) => {
      if (ok) {
        store.set(YT_OK, Date.now());
        showCovers();
      }
      dlg.onclose = null;
      if (dlg.open) dlg.close();
      ytAsk = null;
      res(ok);
    };
    $("ytokYes").onclick = () => done(true);
    $("ytokNo").onclick = () => done(false);
    dlg.onclose = () => done(false);
    dlg.showModal();
    $("ytokYes").focus();
  });
  return ytAsk;
}
function playAt(i, fly) {
  if (!store.get(YT_OK, 0)) {
    askYouTube().then((ok) => ok && playAt(i, fly));
    return;
  }
  clearTimeout(errT);
  qi = (i + queue.length) % queue.length;
  const d = byId(queue[qi]);
  if (!d) return;
  const v = vid(d);
  // vista previa de 30 s (playPreview): solo para esta canción y esta vez
  curWin = pvNext && pvNext.id === d.id ? pvNext : null;
  pvNext = null;
  const wasHidden = $("player").hidden;
  nowId = d.id;
  nowCity = d.city || "";
  connTo = (d.live ? [] : connsOf(d, 10)).map((x) => ({
    k: x.id,
    g: x.gen,
    a: [CITIES[d.city][3], CITIES[d.city][2]],
    b: [CITIES[x.city][3], CITIES[x.city][2]],
  }));
  $("player").hidden = false;
  if (wasHidden) size();
  $("playAll").hidden = true;
  document.body.classList.add("playing");
  $("pErr").hidden = true;
  drawPlayer();
  markList();
  paintPins();
  const c = CITIES[d.city];
  if (c && fly !== false) flyTo([c[3], c[2]], Math.max(zoom, 1.8));
  const load = (p, x) => {
    const l = plOf(x);
    if (l) p.loadPlaylist({ list: l, listType: "playlist", index: 0 });
    else if (curWin) p.loadVideoById({ videoId: x, startSeconds: curWin.start, endSeconds: curWin.end });
    else p.loadVideoById(x);
  };
  const go = () => {
    if (ytP && ytIsReady) {
      load(ytP, v);
    } else if (ytP) {
      pend = v;
    } else {
      const l = plOf(v);
      ytP = new YT.Player("ytplayer", {
        width: "100%",
        height: "100%",
        host: "https://www.youtube-nocookie.com",
        ...(l ? {} : { videoId: v }),
        playerVars: {
          autoplay: 1,
          playsinline: 1,
          rel: 0,
          origin: location.origin,
          ...(l ? { listType: "playlist", list: l } : {}),
          ...(!l && curWin ? { start: curWin.start, end: curWin.end } : {}),
        },
        events: {
          onReady: (e) => {
            ytIsReady = true;
            if (pend) {
              load(e.target, pend);
              pend = null;
            } else e.target.playVideo();
          },
          onStateChange: onState,
          onError: onErr,
        },
      });
    }
  };
  if (window.YT && YT.Player) go();
  else loadYT().then(go);
}
const multi = () => queue.length > 1 || mode === "viaje";
function onState(e) {
  pState = e.data;
  const d = byId(nowId);
  if (e.data === 0) {
    if (multi()) advance();
    return;
  }
  if (e.data === 1 && d && (d.ch || d.pl) && multi() && ytP.getPlaylistIndex && ytP.getPlaylistIndex() > 0) {
    advance();
    return;
  }
  drawToggle();
}
function advance() {
  if (mode === "viaje" && qi >= queue.length - 1) {
    const n = journeyNext();
    if (n) queue.push(n.id);
  }
  if (queue.length) playAt(qi + 1);
}
function connsOf(d, lim) {
  const out = [],
    seen = new Set([countryOf(d)]);
  const take = (pool) => {
    if (!pool || !pool.length) return;
    const st = Math.floor(Math.random() * pool.length);
    for (let i = 0; i < pool.length && out.length < lim; i++) {
      const x = pool[(st + i) % pool.length],
        c = countryOf(x);
      if (!c || seen.has(c) || x.id === d.id || !vid(x)) continue;
      seen.add(c);
      out.push(x);
    }
  };
  if (d.sub && d.sub !== GEN[d.gen].n) take(SUBIDX.get(d.sub));
  if (out.length < lim) take(SUBIDX.get("#" + d.gen));
  return out;
}
function journeyNext() {
  const d = byId(queue[queue.length - 1]);
  if (!d) return null;
  const recent = new Set(
    queue.slice(-15).map((id) => {
      const x = byId(id);
      return x && countryOf(x);
    }),
  );
  let c = connsOf(d, 40).filter((x) => !recent.has(countryOf(x)));
  if (!c.length) c = connsOf(d, 40);
  if (!c.length)
    for (let i = 0; i < 80 && !c.length; i++) {
      const x = DATA[Math.floor(Math.random() * DATA.length)];
      if (vid(x) && countryOf(x) !== countryOf(d) && (state.gen < 0 || x.gen === state.gen)) c = [x];
    }
  return c[0] || null;
}
function startJourney(id) {
  stopAll();
  const d = byId(id);
  if (!d || !vid(d)) return;
  mode = "viaje";
  queue = [id];
  qi = 0;
  playAt(0, true);
}
function onErr() {
  const d = byId(nowId);
  showErr(
    `Este video no se puede reproducir fuera de YouTube. <a href="${d ? ytUrl(d) : "#"}" target="_blank" rel="noopener">Ábrelo en YouTube</a>${multi() ? ". Pasamos a la siguiente." : "."}`,
  );
  if (d) {
    BAD.add(rawVid(d));
    store.set("gm-bad", [...BAD].slice(-3000));
  }
  if (multi()) errT = setTimeout(advance, 1800);
}
function showErr(h) {
  $("pErr").innerHTML = h;
  $("pErr").hidden = false;
}
function drawToggle() {
  const on = pState === 1 || pState === 3;
  $("pToggle").innerHTML = on ? PAUSE : PLAY;
  $("pToggle").setAttribute("aria-label", on ? "Pausar" : "Reproducir");
  document.body.classList.toggle("pnow", pState === 1);
}
// dónde escuchar la ficha sin pérdida (src/lib/hifi.js): el audio de YouTube viene comprimido
function openHifi(d) {
  if (!d) return;
  const title = d.ch ? "" : d.song || d.obra;
  $("hifiFor").textContent = title ? `${title}, de ${d.art}` : d.art;
  $("hifiList").innerHTML = hifiLinks({ art: d.art, title })
    .map(
      (x) =>
        `<a class="flex min-h-14 items-center justify-between gap-3 rounded-md border border-edge bg-deep px-4 py-2.5 text-ink no-underline hover:border-neon" href="${esc(x.u)}" target="_blank" rel="noopener noreferrer"><span><b class="block text-base">${esc(x.n)}</b><span class="block text-[13px] text-dim">${esc(x.q)}</span></span><span class="text-sm font-bold text-neon-ink" aria-hidden="true">Buscar ↗</span></a>`,
    )
    .join("");
  $("hifi").showModal();
}
$("pHifi").onclick = () => openHifi(byId(nowId));
function drawPlayer() {
  const d = byId(nowId);
  if (!d) return;
  const c = CITIES[d.city];
  $("pTitle").textContent = d.song || d.obra;
  $("pSub").textContent = d.live
    ? `${d.art}${d.al ? ", " + d.al : ""}. ${curWin ? "Vista previa de 30 s" : "Encontrada en YouTube Music, fuera del mapa"}`
    : `${d.ch ? "Canal oficial" : d.art}, ${c[0]}${d.year ? " " + d.year : ""}${d.pl ? ". Disco completo" : ""}`;
  $("pPos").textContent =
    mode === "viaje" ? `Parada ${qi + 1}` : queue.length > 1 ? `${fmtN(qi + 1)} de ${fmtN(queue.length)}` : "";
  const prev = mode === "viaje" && qi > 0 && byId(queue[qi - 1]);
  if (prev) {
    const via = prev.sub === d.sub && d.sub !== GEN[d.gen].n ? d.sub : GEN[d.gen].n;
    $("pConn").textContent = `Viaje: de ${countryOf(prev)} a ${countryOf(d)}, unidas por ${via}`;
    $("pConn").hidden = false;
  } else if (connTo.length) {
    $("pConn").textContent = `${d.sub} también suena en ${connTo
      .slice(0, 3)
      .map((x) => countryOf(byId(x.k)))
      .join(", ")}${connTo.length > 3 ? " y más" : ""}. Las líneas del globo muestran esas conexiones.`;
    $("pConn").hidden = false;
  } else $("pConn").hidden = true;
  $("pTrip").setAttribute("aria-pressed", mode === "viaje");
  // el viaje necesita el lugar de la canción: las encontradas en YouTube no lo tienen
  $("pTrip").hidden = !!d.live;
  $("pYt").href = ytUrl(d);
  drawToggle();
}
function markList() {
  document.querySelectorAll("#list .trk").forEach((r) => {
    const on = r.dataset.id === nowId;
    r.classList.toggle("on", on);
    const b = r.querySelector(".ip");
    if (b) b.innerHTML = on ? EQ : PLAY;
    const t = r.querySelector(".it");
    if (t) {
      const tag = t.querySelector(".nowtag");
      if (on && !tag) t.insertAdjacentHTML("beforeend", NOWTAG);
      if (!on && tag) tag.remove();
    }
  });
  document.querySelectorAll("#learn .lv").forEach((r) => r.setAttribute("aria-current", r.dataset.id === nowId));
  const cp = $("cardPlay");
  if (cp && state.open) cp.textContent = state.open === nowId ? "Sonando ahora" : "Escuchar aquí";
}
$("pToggle").onclick = () => {
  if (!ytP || !ytIsReady) return;
  if (pState === 1) ytP.pauseVideo();
  else ytP.playVideo();
};
$("pNext").onclick = advance;
const repUrl = (d) =>
  `reclamos.html?link=${encodeURIComponent(ytUrl(d))}&obra=${encodeURIComponent((d.song || d.obra) + ", " + d.art)}`;
$("pRep").onclick = () => {
  const d = byId(nowId);
  if (!d) return;
  window.open(repUrl(d), "_blank", "noopener");
  BAD.add(rawVid(d));
  store.set("gm-bad", [...BAD].slice(-3000));
  showErr(
    "Ocultamos este video en este navegador y abrimos el formulario de reclamo en otra pestaña." +
      (multi() ? " Pasamos a la siguiente." : ""),
  );
  if (multi()) {
    clearTimeout(errT);
    errT = setTimeout(advance, 1500);
  } else if (ytP && ytIsReady) ytP.stopVideo();
  markList();
};
$("pTrip").onclick = () => {
  if (mode === "viaje") {
    mode = "lista";
    drawPlayer();
    paintPins();
    return;
  }
  mode = "viaje";
  queue = [nowId];
  qi = 0;
  drawPlayer();
  paintPins();
};
$("tripBtn").onclick = () =>
  startJourney(nowId || lastShown[Math.floor(Math.random() * Math.min(lastShown.length, 30))]);
$("pPrev").onclick = () => {
  if (ytP && ytIsReady && ytP.getCurrentTime && ytP.getCurrentTime() > 5) {
    ytP.seekTo(0, true);
    return;
  }
  playAt(qi - 1);
};
$("pClose").onclick = () => {
  clearTimeout(errT);
  if (ytP && ytIsReady) ytP.stopVideo();
  $("player").hidden = true;
  $("playAll").hidden = false;
  document.body.classList.remove("playing", "pnow");
  nowId = "";
  nowCity = "";
  connTo = [];
  mode = "lista";
  size();
  markList();
  paintPins();
};
$("playAll").onclick = () => {
  stopAll();
  playQueue(lastShown, lastShown[0]);
};

/* ficha */
const showList = () => {
  $("card").hidden = true;
  $("list").hidden = false;
};
// cierra la ficha y vuelve a la lista
function closeCard() {
  state.open = "";
  stopTour();
  showList();
}
const openCard = (id, fromTour) => {
  const d = DATA.find((x) => x.id === id);
  if (!d) return;
  state.open = id;
  if (!fromTour) stopAll();
  // la ficha abierta tiene que verse en el mapa: si es de otro lustro, el mapa pasa a ese lustro
  if (d.gen === state.gen && (d.year ? state.nd || d.year < state.y0 || d.year > state.y1 : !state.nd)) {
    state.lk = d.year ? String(d.year) : SF;
    render();
  }
  const c = CITIES[d.city],
    g = GEN[d.gen],
    url = links[d.id] || d.url || "",
    q = encodeURIComponent(d.art + " " + d.obra),
    v = vid(d);
  // relacionadas: mismo lugar y mismo género (un género a la vez)
  const rel = DATA.filter((x) => x.id !== d.id && x.city === d.city && x.gen === d.gen).slice(0, 4),
    conn = connsOf(d, 6);
  $("card").style.setProperty("--c", g.c);
  $("card").innerHTML =
    `<div class="flex items-center justify-between gap-2"><button class="linkbtn" type="button" id="back">← Volver a resultados</button><button class="xbtn sm" type="button" id="cardX" aria-label="Cerrar la ficha">×</button></div>
  <div class="flex items-center gap-3.5"><span class="av size-14! text-xl!" style="--c:${g.c}" aria-hidden="true">${esc(ini(d.art))}</span><div><h2 class="mt-1.5 mb-1 text-[30px] leading-[1.05] font-bold tracking-tight text-balance max-[520px]:text-[26px]">${esc(d.obra)}</h2><p class="mt-0.5 mb-0 text-lg font-semibold">${esc(d.art)}</p></div></div>
  ${d.ind ? `<p class="mt-2 mb-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm"><span class="${TW.pend} ml-0!">Artista GLOBMUSIC</span><a class="font-semibold text-neon-ink" href="artista.html?a=${encodeURIComponent(d.ind)}">Su página y todas sus plataformas</a></p>${indEvents(d.ind)}` : `<p class="mt-1.5 mb-3 text-[12.5px] text-dim">La foto oficial aparecerá cuando el artista reclame su ficha. <a class="text-ink" href="artistas.html">¿Eres el artista?</a></p>`}
  ${DESC[d.sub] ? `<p class="mt-0 mb-3.5 border-l-4 border-(--c) pl-2.5 text-sm"><b>${esc(d.sub)}:</b> ${esc(DESC[d.sub])}</p>` : ""}
  <dl class="${TW.dl}"><dt>Año</dt><dd>${yearTxt(d)}${d.approx ? " (dato aproximado)" : ""}</dd><dt>Lugar</dt><dd>${c[4] ? `${esc(c[0])} <small>(ubicación aproximada: solo se conoce el país del artista)</small>` : `${esc(c[0])}, ${esc(c[1])}`}</dd><dt>Género</dt><dd>${esc(g.n)}</dd><dt>Subgénero</dt><dd>${esc(d.sub)}</dd><dt>Escena</dt><dd>${esc(d.esc || "Sin escena asignada")}</dd>${filtered() ? `<dt>Por qué aparece</dt><dd>${esc(why(d))}</dd>` : ""}</dl>
  ${v ? `<p class="mt-0 mb-3.5 text-[15px]">${d.ch ? `Canal oficial de <b>${esc(d.art)}</b> en YouTube: suena lo último que publicó.` : d.pl ? `Disco completo <b>${esc(d.obra)}</b>, en la lista oficial de YouTube.` : `Suena <b>${esc(d.song || d.obra)}</b>${d.song && d.song !== d.obra ? `, del disco ${esc(d.obra)}` : ""}.`}</p>` : ""}
  <div class="acts">${v ? `<button class="btn" type="button" id="cardPlay">${d.id === nowId ? "Sonando ahora" : d.ch ? "Escuchar su canal" : d.pl ? "Escuchar el disco completo" : "Escuchar aquí"}</button><a class="btn btn-ghost" href="${ytUrl(d)}" target="_blank" rel="noopener">Ver en YouTube</a><button class="btn btn-ghost" type="button" id="cardTrip">Viaje desde aquí</button>` : `<a class="btn" href="https://www.youtube.com/results?search_query=${q}" target="_blank" rel="noopener">Buscar en YouTube</a>`}<button class="btn btn-ghost" type="button" id="cardHifi">Alta fidelidad</button></div>
  ${d.wd || d.wdx ? `<section class="my-4 border-t border-edge pt-3.5 [&_h3]:mt-0 [&_h3]:mb-2 [&_h3]:text-[17px]" id="det" aria-live="polite" aria-busy="true"><h3>${esc(detTitle(d))}</h3><p class="${TW.detload}">Buscando los datos de ${d.ch || d.wdk === "artista" ? "este artista" : d.pl || d.wdk === "disco" ? "este disco" : "esta canción"}…</p></section>` : ""}
  ${
    d.ind
      ? ""
      : `<details class="more"><summary>¿Conoces un video mejor o el canal oficial?</summary>
  <form class="mt-2.5 flex flex-wrap gap-2 [&_input]:flex-[1_1_220px]" id="lform"><input type="url" id="lurl" placeholder="Pega el enlace de YouTube" aria-label="Enlace del video" required><button class="btn btn-ghost" type="submit">${url ? "Cambiar enlace" : "Aportar enlace"}</button></form></details>`
  }
  <p class="msg" id="lmsg" role="status"></p>
  <div class="acts mt-3.5"><button class="btn btn-ghost" type="button" id="cardSounds">Sonidos para crear en este estilo</button></div>
  ${rel.length ? `<div class="${TW.rel}"><p>Relacionadas por escena y lugar</p>${rel.map((x) => relRow(x, x.year || "s/f")).join("")}</div>` : ""}
  ${conn.length ? `<div class="${TW.rel}"><p>Conexiones: ${esc(d.sub && d.sub !== g.n ? d.sub : g.n)} en otros países</p>${conn.map((x) => relRow(x, esc(countryOf(x)), ";font-size:15px")).join("")}</div>` : ""}
  ${d.wd ? `<p class="${TW.src}">Dato de <a href="https://www.wikidata.org/wiki/${d.wd}" target="_blank" rel="noopener">Wikidata</a>, la base abierta de Wikipedia. Lugar: origen del artista.</p>` : d.mb ? `<p class="${TW.src}">Dato de <a href="https://musicbrainz.org/" target="_blank" rel="noopener">MusicBrainz</a>, la enciclopedia abierta de la música. Lugar: origen del artista. Estilo: el del artista en Wikidata o, si no lo tiene, en <a href="https://www.discogs.com/" target="_blank" rel="noopener">Discogs</a>.</p>` : ""}
  <p class="${TW.src}"><a href="${repUrl(d)}" target="_blank" rel="noopener">Reportar un problema con esta ficha</a>: derechos, video no oficial o datos equivocados.</p>`;
  $("list").hidden = true;
  $("card").hidden = false;
  $("back").onclick = $("cardX").onclick = closeCard;
  $("card")
    .querySelectorAll(".rel .item")
    .forEach((b) => (b.onclick = () => openCard(b.dataset.id)));
  $("cardSounds").onclick = openSounds;
  $("cardHifi").onclick = () => openHifi(d);
  if ($("cardTrip")) $("cardTrip").onclick = () => startJourney(d.id);
  if ($("cardPlay"))
    $("cardPlay").onclick = () =>
      playQueue(d.ch || d.pl ? [d.id] : lastShown.includes(d.id) ? lastShown : [d.id, ...rel.map((x) => x.id)], d.id);
  $("lform").onsubmit = (e) => {
    e.preventDefault();
    let u;
    try {
      u = new URL($("lurl").value.trim());
    } catch (x) {
      $("lmsg").textContent = "Ese enlace no es válido. Copia la dirección completa, empezando por https://";
      return;
    }
    if (!OK_HOSTS.test(u.hostname)) {
      $("lmsg").textContent = "Por ahora aceptamos enlaces de YouTube, Bandcamp, SoundCloud, Audius o Spotify.";
      return;
    }
    links[d.id] = u.href;
    store.set("gm2-links", links);
    openCard(d.id);
    $("lmsg").textContent = ytId(u.href)
      ? "Enlace guardado: desde ahora esta ficha suena con ese video. Un curador lo revisará."
      : "Enlace guardado. Solo los enlaces de YouTube suenan dentro de la app; los demás abren la fuente.";
  };
  if (d.wd || d.wdx) loadDetail(d);
  flyTo([c[3], c[2]], Math.max(zoom, 1.8));
  $("card").scrollIntoView({ behavior: RM ? "auto" : "smooth", block: "nearest" });
};
/* ficha completa: /api/ficha trae de Wikidata y Wikipedia compositores, productores, sello, duración, etc. */
const DET = new Map();
const capF = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const fmtDate = (iso) => {
  if (!iso) return "";
  if (iso.endsWith("-01-01")) return iso.slice(0, 4); // Wikidata guarda solo el año como 1 de enero
  return new Date(iso + "T12:00:00Z").toLocaleDateString("es", { day: "numeric", month: "long", year: "numeric" });
};
const fmtDur = (s) =>
  (s >= 3600 ? `${Math.floor(s / 3600)} h ` : "") + `${Math.floor((s % 3600) / 60)}:${String(s % 60).padStart(2, "0")}`;
const LINKS = [
  ["wikipedia", "Wikipedia"],
  ["wikipediaEn", "Wikipedia en inglés"],
  ["musicbrainz", "MusicBrainz"],
  ["spotify", "Spotify"],
  ["web", "Sitio oficial"],
  ["wikidata", "Wikidata"],
];
// título de la sección: en las curadas sin código de la canción, la ficha es del disco o del artista
const detTitle = (d) =>
  d.wdk === "artista"
    ? `Sobre ${d.art}`
    : d.wdk === "disco" && !d.pl
      ? "Ficha del disco que la contiene"
      : "Ficha completa";
function drawDetail(d, f) {
  const box = $("det");
  if (!box) return;
  box.setAttribute("aria-busy", "false");
  if (!f) {
    box.innerHTML = `<h3>${esc(detTitle(d))}</h3><p class="${TW.detload}">No pudimos traer los datos ahora. Vuelve a abrir la ficha en unos minutos.</p>`;
    return;
  }
  const art = !!d.ch || d.wdk === "artista",
    alb = !!d.pl || d.wdk === "disco";
  const list = (a) => a.map((x) => esc(capF(x))).join(", ");
  const rows = [
    [art ? (f.birth ? "Nacimiento" : "Formación") : "Lanzamiento", fmtDate(art ? f.birth || f.inception : f.date)],
    ["Duración", f.dur ? fmtDur(f.dur) : ""],
    [alb ? "" : "Disco", !art && !alb && f.album ? list(f.album) : ""],
    ["Interpretación", !art && f.perf ? list(f.perf) : ""],
    ["Composición", f.comp ? list(f.comp) : ""],
    ["Letra", f.lyr ? list(f.lyr) : ""],
    ["Producción", f.prod ? list(f.prod) : ""],
    ["Sello", f.label ? list(f.label) : ""],
    ["Idioma", f.lang ? list(f.lang) : ""],
    // en Wikidata, «tiene partes» son los integrantes de una banda pero las canciones de un disco
    ["Integrantes", art && f.members ? list(f.members) : ""],
    ["Origen", f.origin ? list(f.origin) : f.birthplace ? list(f.birthplace) : ""],
    ["Instrumentos", f.instrument ? list(f.instrument) : ""],
    ["Géneros", f.genre ? list(f.genre) : ""],
    ["País", f.country ? list(f.country) : ""],
  ].filter(([k, v]) => k && v);
  const links = LINKS.filter(([k]) => f.links && f.links[k] && !(k === "wikipediaEn" && f.links.wikipedia));
  let h = `<h3>${esc(detTitle(d))}</h3>`;
  // si Wikidata o Wikipedia no lo tienen en español, se muestra en inglés y se avisa
  const en = (lang) => (lang && lang !== "es" ? ` <span class="text-xs text-dim" lang="es">(en inglés)</span>` : "");
  if (f.desc)
    h += `<p class="mt-0 mb-2.5 text-sm text-dim" lang="${esc(f.descLang || "es")}">${esc(capF(f.desc))}.${en(f.descLang)}</p>`;
  if (rows.length) h += `<dl class="${TW.dl}">${rows.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join("")}</dl>`;
  const tracks = alb ? f.tracks || f.members : null;
  if (tracks)
    h += `<p class="mt-3 mb-1 text-sm font-bold">Canciones del disco</p><ol class="mt-0 mb-2.5 list-decimal columns-2 pl-[22px] text-sm max-[600px]:columns-1">${tracks.map((t) => `<li>${esc(t)}</li>`).join("")}</ol>`;
  if (f.wiki)
    h += `<blockquote class="mx-0 my-3 border-l-4 border-(--c) bg-panel px-3 py-2.5 text-sm leading-normal [&_small]:mt-1.5 [&_small]:block [&_small]:text-xs [&_small]:text-dim" lang="${esc(f.wiki.lang)}">${esc(f.wiki.extract)} <a href="${esc(f.wiki.url)}" target="_blank" rel="noopener">Seguir leyendo en Wikipedia</a><small lang="es">${f.wiki.lang !== "es" ? "Wikipedia no tiene este artículo en español: el resumen está en inglés. " : ""}Texto de Wikipedia bajo licencia <a href="https://creativecommons.org/licenses/by-sa/4.0/deed.es" target="_blank" rel="noopener">CC BY-SA 4.0</a>.</small></blockquote>`;
  if (!rows.length && !f.wiki && !f.desc)
    h += `<p class="${TW.detload}">Wikidata todavía no tiene más datos de esta ficha. Si los conoces, puedes completarlos ahí.</p>`;
  if (links.length)
    h += `<p class="mt-2 mb-0 flex flex-wrap gap-x-3.5 gap-y-1.5 text-sm">${links.map(([k, n]) => `<a href="${esc(f.links[k])}" target="_blank" rel="noopener">${n}</a>`).join("")}</p>`;
  box.innerHTML = h;
}
function loadDetail(d) {
  const q = d.wd || d.wdx;
  if (DET.has(q)) return drawDetail(d, DET.get(q));
  fetch("/api/ficha?id=" + encodeURIComponent(q))
    .then((r) => (r.ok ? r.json() : null))
    .catch(() => null)
    .then((f) => {
      if (f) DET.set(q, f);
      // si mientras tanto se abrió otra ficha, no se toca
      if (state.open === d.id) drawDetail(d, f);
    });
}
$("list").addEventListener("click", (e) => {
  if (e.target.closest("#moreRows")) {
    listLim += 150;
    drawList();
    return;
  }
  const p = e.target.closest(".ip");
  if (p) {
    stopAll();
    playQueue(lastShown, p.dataset.id);
    return;
  }
  const b = e.target.closest(".item");
  if (b) openCard(b.dataset.id);
});

/* living modes */
let tourT = 0,
  tourList = [],
  tourI = 0,
  yearsT = 0;
function stopTour() {
  clearInterval(tourT);
  tourT = 0;
  $("tourPill").hidden = true;
}
const stepTour = () => {
  if (tourI >= tourList.length) {
    stopTour();
    return;
  }
  const d = tourList[tourI++];
  $("tourTxt").textContent = `Viaje guiado ${tourI} de ${tourList.length}: ${CITIES[d.city][0]}, ${yearTxt(d)}`;
  openCard(d.id, true);
};
if ($("startTour"))
  $("startTour").onclick = () => {
    stopYears();
    auto = false;
    tourList = DATA.filter(match)
      .sort((a, b) => a.year - b.year)
      .slice(0, 20);
    if (!tourList.length) return;
    tourI = 0;
    $("tourPill").hidden = false;
    stepTour();
    tourT = setInterval(stepTour, 6000);
  };
$("stopTour").onclick = stopTour;
function stopYears() {
  clearInterval(yearsT);
  yearsT = 0;
  $("playYears").setAttribute("aria-pressed", "false");
  $("playYears").textContent = "Recorrer lustros";
}
// recorre los lustros con temas del más antiguo al más nuevo y vuelve al que estaba elegido
$("playYears").onclick = () => {
  if (yearsT) {
    stopYears();
    return;
  }
  stopTour();
  const b = luBlocks(),
    back = luI,
    seq = b.map((x, i) => [x, i]).filter(([x]) => x.n > 0 && !x.nd);
  if (seq.length < 2) return;
  let k = 0;
  $("playYears").setAttribute("aria-pressed", "true");
  $("playYears").textContent = "Detener";
  const tick = () => {
    if (k >= seq.length) {
      stopYears();
      setLustro(back);
      return;
    }
    setLustro(seq[k++][1], true);
  };
  tick();
  yearsT = setInterval(tick, RM ? 2200 : 1400);
};

/* panel de sonidos (src/ui/sounds.js) */
const openSounds = setupSounds({
  $,
  state,
  getData: () => DATA,
  loaded: LOADED,
  ensureGenre,
  stopAll,
  playQueue,
  playIcon: PLAY,
});

/* events */
const setSub = (s) => {
  stopAll();
  state.sub = s;
  syncUrl();
  showList();
  render();
};
document.querySelector(".filters").addEventListener("click", (e) => {
  if (e.target.closest("#changeGen")) return openStart();
  if (e.target.closest("#allSubs")) {
    state.allSubs = !state.allSubs;
    renderChips();
    $("allSubs").focus();
    return;
  }
  const b = e.target.closest(".subitem");
  if (!b || b.dataset.s === undefined) return;
  const s = b.dataset.s,
    root = rootOfSub(treeOf(state.gen), s);
  // tocar el elegido lo suelta: una rama hija vuelve a su rama principal, la principal vuelve a todo el género
  setSub(state.sub !== s ? s : root === s ? "" : root);
});
$("pulse").addEventListener("click", (e) => {
  const b = e.target.closest(".subitem");
  if (b && b.dataset.ps !== undefined) setSub(b.dataset.ps);
});
$("luR").oninput = (e) => setLustro(+e.target.value);
$("luPrev").onclick = () => setLustro(stepLustro(luBlocks(), luI, -1));
$("luNext").onclick = () => setLustro(stepLustro(luBlocks(), luI, 1));
$("country").onchange = (e) => {
  stopAll();
  state.country = e.target.value;
  state.focus = "";
  showList();
  render();
};
$("sort").onchange = (e) => {
  state.sort = e.target.value;
  rndSeed = Math.random();
  store.set("gm-sort", state.sort);
  render();
};
$("reset").onclick = () => {
  stopAll();
  state.sub = "";
  syncUrl();
  state.country = "";
  state.focus = "";
  $("country").value = "";
  showList();
  render();
};
// suelta el lugar elegido (pin o ciudad): lista completa y el globo se aleja de forma suave
function clearFocus() {
  if (!state.focus) return;
  state.focus = "";
  showList();
  render();
  const r = proj.rotate();
  if (preFocusZoom && preFocusZoom < zoom) flyTo([-r[0], -r[1]], preFocusZoom);
  preFocusZoom = 0;
}
$("clearFocus").onclick = clearFocus;
const openSuggest = () => {
  $("smsg").textContent = "";
  $("suggest").showModal();
};

// diálogos: × en todos, Escape y clic fuera cierran (la pantalla de inicio, solo con un género elegido)
setupDialogs({ canClose: (dlg) => dlg.id !== "start" || state.gen >= 0 });
$("sform").onsubmit = (e) => {
  e.preventDefault();
  const u = $("sUrl").value.trim();
  let href = "";
  if (u) {
    try {
      const x = new URL(u);
      if (!OK_HOSTS.test(x.hostname)) throw 0;
      href = x.href;
    } catch (z) {
      $("smsg").textContent = "El enlace debe ser de YouTube, Bandcamp, SoundCloud, Audius o Spotify.";
      return;
    }
  }
  const n = {
    id: "u" + Date.now(),
    art: $("sArt").value.trim(),
    obra: $("sObra").value.trim(),
    year: +$("sYear").value,
    city: $("sCity").value,
    gen: +$("sGen").value,
    sub: $("sSub").value,
    esc: "",
    url: href,
  };
  if (!n.art || !n.obra || !n.year) {
    $("smsg").textContent = "Completa artista, obra y año.";
    return;
  }
  extra.push(n);
  store.set("gm2-extra", extra);
  build();
  $("sform").reset();
  fillSubs();
  $("suggest").close();
  render();
  openCard(n.id);
};
const drawSample = () => {
  $("sample").firstChild.textContent =
    `Toda la música suena dentro de la app con el reproductor oficial de YouTube: canciones, discos completos y canales oficiales de artistas. La música se queda en YouTube; GLOBMUSIC la ordena por lugar, época y estilo y la conecta entre países. No alojamos, no descargamos ni vendemos música.`;
};
drawSample();

/* friendly search */
// artistas de lo ya descargado, agrupados: nombre normalizado, cuántas fichas tiene y la primera.
// Se rehace solo cuando cambian los datos.
let artIx = null,
  artIxN = -1;
function artIndex() {
  if (artIxN === DATA.length && artIx) return artIx;
  const m = new Map();
  for (const d of DATA) {
    const k = normA(d.art);
    const a = m.get(k);
    if (a) a.c++;
    else m.set(k, { n: norm(d.art), d, c: 1 });
  }
  artIx = [...m.values()];
  artIxN = DATA.length;
  return artIx;
}
const soN = (d) => d._s || (d._s = norm(d.song || d.obra));
// estilos y géneros para buscar por nombre (los géneros pesan más a igual coincidencia)
const styleList = () =>
  subsByLen.map(([s, i]) => ({ s, i, n: norm(s) })).concat(GEN.map((g, i) => ({ s: g.n, i, n: norm(g.n), g: 1 })));
// el estilo más parecido a t, para corregir errores de tipeo ("cumbai")
const typoStyle = (t) => rank(t, styleList(), (x) => x.n, { max: 1, weight: (x) => x.g || 0 })[0];
// se aceptan errores de tipeo en un artista solo si t es largo y no se parece más a un estilo
const typoOk = (t) => t.length >= 5 && !typoStyle(t);
// el mejor artista para el texto t
const bestArt = (t) => rank(t, artIndex(), (x) => x.n, { max: 1, weight: (x) => x.c, fuzzy: typoOk(t) })[0]?.d;
let subsByLen = subsByLength(GEN);
let cityByLen = Object.entries(CITIES).sort((a, b) => b[1][0].length - a[1][0].length);
// búsqueda en lenguaje natural (src/lib/search.js) con el vocabulario de lo ya descargado
const parseQ = (raw) =>
  parseQuery(raw, {
    subsByLen,
    cityByLen,
    countries,
    adj: ADJ,
    famSyn: FAMSYN,
    findArt: (t) => (bestArt(t) || DATA.find((d) => soN(d) === t))?.id,
  });
// lo que se entendió de una búsqueda, en palabras: ["estilo rock", "lugar Concepción", …]
function qBits(p) {
  const bits = [];
  if (p.subs.length) bits.push(`estilo ${p.subs.join(" y ")}`);
  else if (p.gens.length) bits.push(`estilo ${p.gens.map((g) => GEN[g].n).join(" y ")}`);
  if (p.city) bits.push(`lugar ${CITIES[p.city][0]}`);
  else if (p.country) bits.push(`país ${p.country}`);
  if (p.y0) bits.push(`años ${p.y0} a ${p.y1}`);
  return bits;
}
// búsquedas recientes, solo en este navegador
const RECENT_N = 6;
let recent = store
  .get("gm-recent", [])
  .filter((x) => typeof x === "string")
  .slice(0, RECENT_N);
function remember(raw) {
  const q = raw.trim().slice(0, 80);
  if (q.length < 2) return;
  recent = [q, ...recent.filter((x) => norm(x) !== norm(q))].slice(0, RECENT_N);
  store.set("gm-recent", recent);
}
function applyQ(raw, fixedFrom) {
  const p = parseQ(raw);
  const tg = p.gens.length ? p.gens[0] : -1;
  if (tg >= 0 && !LOADED.has(tg)) {
    ensureGenre(tg).then(() => applyQ(raw, fixedFrom));
    return;
  }
  // un artista de un género que todavía no se descargó: se cambia a ese género
  if (!p.art && !p.subs.length && !p.gens.length && !p.city && !p.country && !p.y0) {
    const hit = findArtist(norm(raw));
    if (hit && !LOADED.has(hit.g)) {
      goGenre(hit.g);
      ensureGenre(hit.g).then(() => applyQ(raw));
      return;
    }
    // un error de tipeo en un estilo ("cumbai"): se busca el estilo más parecido
    const fix = !hit && !fixedFrom && typoStyle(norm(raw));
    if (fix) {
      $("q").value = fix.s;
      applyQ(fix.s, raw);
      return;
    }
  }
  remember(raw);
  if (p.art) {
    $("learn").hidden = true;
    const a = IDX.get(p.art);
    if (a && a.gen !== state.gen) goGenre(a.gen);
    openCard(p.art);
    return;
  }
  // nada de la biblioteca: se busca directo en YouTube
  if (!qBits(p).length && !fixedFrom) {
    liveSearch(raw);
    return;
  }
  stopAll();
  // un género a la vez: el de la búsqueda, o se mantiene el elegido
  if (p.gens.length) state.gen = p.gens[0];
  state.sub = p.subs[0] || "";
  state.allSubs = false;
  syncUrl(true);
  state.country = p.country || "";
  state.focus = p.city || "";
  // una época en la búsqueda («años 70») lleva a su primer lustro; si no, se queda el elegido
  if (p.y0) state.lk = String(p.y0);
  $("country").value = state.country;
  showList();
  render();
  const bits = qBits(p);
  const n = DATA.filter(match).filter((d) => !state.focus || d.city === state.focus).length;
  const sk = p.subs[0] || (p.gens.length ? GEN[p.gens[0]].n : ""),
    gi = p.gens[0];
  let html = fixedFrom
    ? `<p class="text-[13px] text-dim">No encontré «${esc(fixedFrom)}»; busqué «${esc(raw)}».</p>`
    : "";
  html += bits.length
    ? `<p class="font-bold">Entendí: ${esc(bits.join(", "))}. Encontré ${n} ${n === 1 ? "ficha" : "fichas"}.</p>`
    : `<p class="font-bold">No reconocí un artista, estilo, lugar ni época en «${esc(raw)}».</p><p>Prueba con un artista, un estilo (cumbia, tango, rock nacional), un lugar (Lima, Chile) o una década (años 70), o <button class="linkbtn" type="button" id="qYt">búscalo en YouTube</button>.</p>`;
  if (sk && DESC[sk]) {
    const where = d3
      .rollups(
        DATA.filter((d) => (p.subs.length ? d.sub === sk : d.gen === gi)),
        (v) => v.length,
        (d) => d.city,
      )
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([c]) => CITIES[c][0]);
    html += `<div class="mt-2.5 mb-1 border-l-4 border-(--c) py-1.5 pl-3 text-sm" style="--c:${GEN[gi].c}"><b class="block text-base">Qué es ${esc(sk)}</b>${esc(DESC[sk])}${where.length ? ` En el mapa: ${esc(where.join(", "))}.` : ""}</div>`;
  }
  html += `<button class="linkbtn" type="button" id="undoQ">Quitar esta búsqueda</button>`;
  $("learn").innerHTML = LEARN_X + html;
  $("learn").hidden = false;
  $("undoQ").onclick = () => {
    $("q").value = "";
    $("learn").hidden = true;
    $("reset").click();
  };
  if ($("qYt")) $("qYt").onclick = () => liveSearch(raw);
  if (p.city) {
    const c = CITIES[p.city];
    flyTo([c[3], c[2]], Math.max(zoom, 2.2));
  }
  $("learn").scrollIntoView({ behavior: RM ? "auto" : "smooth", block: "nearest" });
}
// Búsqueda en YouTube Music (/api/musica, src/lib/youtubeMusicService.js) de lo que no está en la
// biblioteca. Los resultados suenan en el reproductor de la app, pero no tienen lugar ni estilo: no
// aparecen en el globo. Las carátulas vienen de Google (i.ytimg.com): se muestran recién después del
// permiso para YouTube; antes, un recuadro vacío.
// Cada texto se pide una sola vez por visita (y el servidor guarda la respuesta un día): la cuota
// diaria de YouTube alcanza para pocas búsquedas.
const ytCache = new Map();
// si el servidor frenó por el límite de búsquedas, no se vuelve a pedir hasta que pase el plazo
let ytHold = { until: 0, error: "" };
function ytFetch(q) {
  const k = norm(q);
  if (!ytCache.has(k) && Date.now() < ytHold.until) return Promise.resolve({ error: ytHold.error });
  if (!ytCache.has(k))
    ytCache.set(
      k,
      searchSongs({ q })
        .then((songs) => ({
          items: songs
            .filter((x) => /^[\w-]{11}$/.test(x.id) && !BLOCK.has(x.id) && !BAD.has(x.id))
            .map((x) => ({
              yt: x.id,
              t: x.title,
              ch: x.artist,
              al: x.album,
              y: x.year,
              ya: x.yearApprox,
              of: x.official,
              dur: x.duration,
            })),
        }))
        .catch((e) => {
          ytCache.delete(k);
          if (e.retry) ytHold = { until: Date.now() + e.retry * 1000, error: e.message };
          return { error: e instanceof TypeError ? "No se pudo conectar. Revisa tu conexión." : e.message };
        }),
    );
  return ytCache.get(k);
}
// los resultados de YouTube se vuelven fichas sin lugar ni estilo, para el reproductor
const regLive = (items) =>
  items.map((x) => {
    const id = "yt:" + x.yt;
    LIVE.set(id, {
      id,
      live: true,
      yt: x.yt,
      obra: x.t,
      song: x.t,
      art: x.ch,
      al: x.al,
      year: x.y,
      dur: x.dur,
      city: null,
      gen: -1,
      sub: "",
    });
    return id;
  });
const ytSub = (x) =>
  `${esc(x.ch)}${x.al && x.al !== x.t ? " · " + esc(x.al) : ""}${x.of ? " · Oficial" : ""}${x.y ? " · " + (x.ya ? "c. " : "") + x.y : ""}`;
// carátula (miniatura del video): con permiso para YouTube se carga; sin permiso, data-cover espera
const coverHTML = (x, cls) => {
  const u = `https://i.ytimg.com/vi/${x.yt}/mqdefault.jpg`;
  return `<img class="${cls} flex-none rounded-sm bg-edge object-cover" alt="" loading="lazy" decoding="async" data-cover="${u}"${store.get(YT_OK, 0) ? ` src="${u}"` : ""}>`;
};
function showCovers() {
  document.querySelectorAll("img[data-cover]:not([src])").forEach((i) => (i.src = i.dataset.cover));
  document.querySelectorAll(".ytCovers").forEach((b) => b.remove());
}
let liveReq = 0;
// × del panel de la búsqueda (explicación o resultados de YouTube): siempre arriba a la derecha
const LEARN_X = `<button class="xbtn sm float-right ml-2" type="button" data-learn-x aria-label="Cerrar la búsqueda">×</button>`;
$("learn").addEventListener("click", (e) => {
  if (e.target.closest("[data-learn-x]")) $("learn").hidden = true;
});
// Respaldo del buscador (src/lib/fallback.js): hasta max artistas y canciones de la biblioteca que
// calzan con lo escrito o con alguna de sus palabras. Cada uno con su acción para pickLib.
function libraryNear(raw, max = 5) {
  const t = norm(raw);
  const out = [];
  const seen = new Set();
  for (const { d, c } of looseFind(t, artIndex(), (a) => a.n, { max, weight: (a) => a.c })) {
    seen.add(normA(d.art));
    out.push({
      it: { k: "a", id: d.id },
      c: GEN[d.gen].c,
      name: d.art,
      title: d.art,
      sub: `${d.sub}, ${CITIES[d.city][0]} · ${c} ${c === 1 ? "ficha" : "fichas"}`,
    });
  }
  if (ARTS)
    for (const a of looseFind(t, ARTS, (x) => x[1], { max: max * 2 })) {
      if (out.length >= max) break;
      if (seen.has(normA(a[0]))) continue;
      seen.add(normA(a[0]));
      const g = genOfArt(a);
      out.push({ it: { k: "ag", v: a[0], g }, c: GEN[g].c, name: a[0], title: a[0], sub: `En ${GEN[g].n}` });
    }
  for (const d of looseFind(t, DATA, soN, { max: 3, fuzzy: false })) {
    if (out.length >= max) break;
    if (seen.has(normA(d.art))) continue;
    out.push({
      it: { k: "a", id: d.id },
      c: GEN[d.gen].c,
      name: d.art,
      title: d.song || d.obra,
      sub: `${d.art}${d.year ? ", " + d.year : ""}`,
    });
  }
  return out;
}
const nearHTML = (list) =>
  list.length
    ? `<p class="mt-3 mb-0 font-bold">En la biblioteca del mapa</p><p class="mt-0 text-[13px] text-dim">Lo más parecido a lo que buscaste, con su lugar y su estilo.</p><ul class="m-0 list-none p-0">${list
        .map(
          (x, i) =>
            `<li><button class="flex w-full min-w-0 cursor-pointer items-center gap-2.5 rounded-md border-0 bg-transparent px-1 py-1.5 text-left hover:bg-deep" type="button" data-near="${i}"><span class="av" style="--c:${x.c}">${esc(ini(x.name))}</span><span class="min-w-0"><span class="block truncate font-bold">${esc(x.title)}</span><span class="block truncate text-[13px] text-dim">${esc(x.sub)}</span></span></button></li>`,
        )
        .join("")}</ul>`
    : "";
function liveSearch(raw) {
  const q = raw.trim();
  if (q.length < 2) return;
  const n = ++liveReq;
  const box = $("learn");
  box.innerHTML = `${LEARN_X}<p class="font-bold" aria-live="polite">No está en el mapa: buscando «${esc(q)}» en YouTube…</p>`;
  box.hidden = false;
  // sin YouTube (límite, caída, sin conexión) o sin resultados: lo más parecido de la biblioteca
  const fail = (msg) => {
    if (n !== liveReq) return;
    const draw = () => {
      const near = libraryNear(q);
      box.innerHTML = `${LEARN_X}<p class="font-bold">${esc(msg)}</p>${nearHTML(near)}<p class="mt-2"><a href="https://www.youtube.com/results?search_query=${encodeURIComponent(q)}" target="_blank" rel="noopener">Buscar «${esc(q)}» en YouTube</a></p>`;
      box.querySelectorAll("[data-near]").forEach((el) => (el.onclick = () => pickLib(near[+el.dataset.near].it)));
    };
    draw();
    // los artistas de toda la biblioteca llegan la primera vez que se usa el buscador
    if (!ARTS) loadArtists().then(() => n === liveReq && !box.hidden && draw());
  };
  ytFetch(q).then(({ items, error }) => {
    if (n !== liveReq) return;
    if (error) return fail(error);
    if (!items.length) return fail(`YouTube no encontró música que se pueda escuchar aquí para «${q}».`);
    const ids = regLive(items);
    box.innerHTML =
      LEARN_X +
      `<p class="font-bold">En YouTube Music: ${items.length} ${items.length === 1 ? "resultado" : "resultados"} para «${esc(q)}»</p>` +
      `<p class="text-[13px] text-dim">No están en el mapa: no sabemos su lugar ni su estilo. Primero van las del artista o su sello. «30 s» escucha un tramo cerca del coro.${store.get(YT_OK, 0) ? "" : `<span class="ytCovers"> <button class="linkbtn" type="button">Mostrar carátulas</button> (se cargan desde YouTube)</span>`}</p>` +
      `<ol class="m-0 mt-2 list-none p-0">${items
        .map(
          (x, i) =>
            `<li class="flex items-center gap-1.5"><button class="lv flex min-w-0 flex-1 cursor-pointer items-center gap-2.5 rounded-md border-0 bg-transparent px-1 py-1.5 text-left hover:bg-deep aria-[current=true]:bg-deep" type="button" data-id="${ids[i]}" aria-label="Escuchar ${esc(x.t)}, de ${esc(x.ch)}">${coverHTML(x, "size-12")}<span class="min-w-0"><span class="block truncate font-bold">${esc(x.t)}</span><span class="block truncate text-[13px] text-dim">${ytSub(x)}</span></span></button><button class="lvp min-h-9 flex-none cursor-pointer rounded-md border border-edge bg-deep px-2.5 font-mono text-[12px] font-semibold hover:border-neon" type="button" data-id="${ids[i]}" aria-label="Escuchar 30 segundos de ${esc(x.t)}">30 s</button></li>`,
        )
        .join("")}</ol>` +
      `<button class="linkbtn mt-1" type="button" id="undoQ">Cerrar</button>`;
    box.querySelectorAll(".lv").forEach((el) => (el.onclick = () => playQueue(ids, el.dataset.id)));
    box.querySelectorAll(".lvp").forEach((el) => (el.onclick = () => playPreview(el.dataset.id)));
    box
      .querySelectorAll(".ytCovers button")
      .forEach((el) => (el.onclick = () => askYouTube().then((ok) => ok && showCovers())));
    $("undoQ").onclick = () => (box.hidden = true);
    markList();
  });
}
let sugItems = [],
  sugI = -1;
const TIPS = [
  "rock de Concepción",
  "cumbia años 70",
  "bossa nova",
  "Violeta Parra",
  "hip hop chileno",
  "k-pop",
  "jazz",
  "reggaetón",
  "música de Lagos",
  "años 80 Argentina",
];
// Clases de Tailwind de las sugerencias: títulos de grupo y punto de color (--c) de estilos y lugares.
// opt (components.css) es también el enganche del teclado y los clics.
const SW = {
  h: "mx-4 mt-2 mb-1 text-[12.5px] font-bold text-dim",
  dot: "mx-[11px] size-3.5 flex-none rounded-full bg-(--c)",
};
// texto con lo escrito resaltado (para las sugerencias)
const hl = (text, t) => {
  const r = span(text, t);
  if (!r) return esc(text);
  return `${esc(text.slice(0, r[0]))}<mark class="bg-transparent text-neon-ink">${esc(text.slice(r[0], r[1]))}</mark>${esc(text.slice(r[1]))}`;
};
// una fila de la lista de sugerencias; lead es el círculo o el punto de color de la izquierda
const optHTML = (lead, title, sub) =>
  `<button class="opt" role="option" type="button" data-i="${sugItems.length - 1}">${lead}<span class="min-w-0"><span class="block truncate font-bold">${title}</span>${sub ? `<span class="block truncate text-[13px] text-dim">${sub}</span>` : ""}</span></button>`;
const dotHTML = (c) => `<span class="${SW.dot}" style="--c:${c}"></span>`;
// resultados de YouTube dentro de las sugerencias, si el texto no cambió mientras tanto
let ytT = 0;
function ytAuto(raw) {
  ytFetch(raw).then(({ items, error }) => {
    const box = $("ytAuto");
    if (!box || $("q").value !== raw) return;
    if (error || !items.length) {
      let h = `<p class="mx-4 mt-0 mb-2 text-[13.5px] text-dim">${esc(error || "YouTube no encontró música que se pueda escuchar aquí.")}</p>`;
      const near = libraryNear(raw, 4);
      if (near.length) h += `<h5 class="${SW.h}">En la biblioteca del mapa</h5>`;
      near.forEach((x) => {
        sugItems.push(x.it);
        h += optHTML(`<span class="av" style="--c:${x.c}">${esc(ini(x.name))}</span>`, esc(x.title), esc(x.sub));
      });
      box.innerHTML = h;
      return;
    }
    const ids = regLive(items);
    let h = "";
    items.slice(0, 6).forEach((x, i) => {
      sugItems.push({ k: "lv", id: ids[i], ids });
      h += optHTML(coverHTML(x, "mx-[3px] size-8"), hl(x.t, norm(raw)), ytSub(x));
    });
    if (items.length > 6) {
      sugItems.push({ k: "yt" });
      h += optHTML(
        dotHTML("var(--color-edge-hi)"),
        `Ver los ${items.length} resultados`,
        "No están en el mapa: no sabemos su lugar ni su estilo",
      );
    }
    box.innerHTML = h;
  });
}
function showSug() {
  clearTimeout(ytT);
  const raw = $("q").value,
    t = norm(raw);
  sugItems = [];
  let h = "";
  if (!t) {
    if (recent.length) {
      h += `<div class="flex items-baseline justify-between pr-4"><h5 class="${SW.h}">Búsquedas recientes</h5><button class="linkbtn text-[12.5px]" type="button" id="recentClr">Borrar</button></div>`;
      recent.forEach((r) => {
        sugItems.push({ k: "r", v: r });
        h += optHTML(dotHTML("var(--color-edge-hi)"), esc(r), "");
      });
    }
    h += `<h5 class="${SW.h}">Prueba buscar</h5><div class="flex flex-wrap gap-1.5 px-4 pt-1 pb-2">${TIPS.map((x) => `<button class="min-h-[34px] cursor-pointer rounded-md border border-edge bg-deep px-3 text-[13.5px] hover:border-neon" type="button" data-tip="${esc(x)}">${esc(x)}</button>`).join("")}</div>`;
    if (!recent.length)
      h += `<h5 class="${SW.h}">Cómo funciona</h5><p class="mx-4 mt-0 mb-2 text-[13.5px] text-dim">Combina artista, estilo, lugar y época en una sola frase. No importan las tildes ni un error de tipeo. Atajo: tecla /.</p>`;
  } else {
    // artistas: primero los ya descargados (con sus fichas), luego los de toda la biblioteca
    // lo parecido (errores de tipeo) solo si nada calza de verdad en ningún grupo
    const exact = (l, key) =>
      l.some((x) => {
        const v = score(t, key(x));
        return v >= 0 && v < 4;
      });
    const fz = !(
      exact(artIndex(), (a) => a.n) ||
      exact(styleList(), (x) => x.n) ||
      (ARTS && t.length > 1 && exact(ARTS, (a) => a[1]))
    );
    const arts = rank(t, artIndex(), (a) => a.n, { max: 5, weight: (a) => a.c, fuzzy: fz });
    const seen = new Set(arts.map((a) => normA(a.d.art)));
    const other = [];
    if (ARTS && t.length > 1 && arts.length < 5) {
      const pick = (fuzzy) => rank(t, ARTS, (a) => a[1], { max: 10, fuzzy }).filter((a) => !seen.has(normA(a[0])));
      const more = pick(fz);
      for (const a of more) {
        if (other.length + arts.length >= 5) break;
        seen.add(normA(a[0]));
        other.push(a);
      }
    }
    // canciones y discos por su título
    const songs =
      t.length >= 3
        ? rank(t, DATA, soN, { max: 3, fuzzy: false }).filter((d) => !seen.has(normA(d.art)) || score(t, soN(d)) <= 1)
        : [];
    const sty = rank(t, styleList(), (x) => x.n, { max: 4, weight: (x) => x.g || 0, fuzzy: fz });
    const cityN = d3.rollup(
      DATA,
      (v) => v.length,
      (d) => d.city,
    );
    const pls = rank(t, Object.entries(CITIES), ([, c]) => norm(c[0] + " " + c[1]), {
      max: 3,
      weight: ([k]) => cityN.get(k) || 0,
      fuzzy: fz,
    });
    // la búsqueda combinada, con lo que se entendería
    const bits = qBits(parseQ(raw));
    sugItems.push({ k: "q" });
    h += optHTML(
      dotHTML("var(--color-neon)"),
      `Buscar «${esc(raw)}»`,
      bits.length ? `Entendí: ${esc(bits.join(" · "))}` : "Combina artista, estilo, lugar y época",
    );
    if (arts.length || other.length) h += `<h5 class="${SW.h}">Artistas</h5>`;
    arts.forEach(({ d, c }) => {
      sugItems.push({ k: "a", id: d.id });
      h += optHTML(
        `<span class="av" style="--c:${GEN[d.gen].c}">${esc(ini(d.art))}</span>`,
        hl(d.art, t),
        `${esc(d.sub)}, ${esc(CITIES[d.city][0])} · ${c} ${c === 1 ? "ficha" : "fichas"}`,
      );
    });
    other.forEach((a) => {
      const g = genOfArt(a);
      sugItems.push({ k: "ag", v: a[0], g });
      h += optHTML(
        `<span class="av" style="--c:${GEN[g].c}">${esc(ini(a[0]))}</span>`,
        hl(a[0], t),
        `En ${esc(GEN[g].n)}`,
      );
    });
    if (songs.length) {
      h += `<h5 class="${SW.h}">Canciones y discos</h5>`;
      songs.forEach((d) => {
        sugItems.push({ k: "a", id: d.id });
        h += optHTML(
          `<span class="av" style="--c:${GEN[d.gen].c}">${esc(ini(d.art))}</span>`,
          hl(d.song || d.obra, t),
          `${esc(d.art)}${d.year ? ", " + d.year : ""}`,
        );
      });
    }
    if (sty.length) {
      h += `<h5 class="${SW.h}">Estilos</h5>`;
      sty.forEach((x) => {
        sugItems.push({ k: "s", v: x.s });
        h += optHTML(dotHTML(GEN[x.i].c), hl(x.s, t), esc(DESC[x.s] || (x.g ? "Género" : "")));
      });
    }
    if (pls.length) {
      h += `<h5 class="${SW.h}">Lugares</h5>`;
      pls.forEach(([k, c]) => {
        const n = cityN.get(k) || 0;
        sugItems.push({ k: "c", v: k });
        h += optHTML(dotHTML("var(--color-neon)"), hl(c[0], t), `${esc(c[1])}, ${n} ${n === 1 ? "ficha" : "fichas"}`);
      });
    }
    if (sugItems.length === 1 && t.length >= 3) {
      // nada en la biblioteca: tras una pausa al escribir, se busca solo en YouTube
      h += `<h5 class="${SW.h}">En YouTube</h5><div id="ytAuto"><p class="mx-4 mt-0 mb-2 text-[13.5px] text-dim" aria-live="polite">No está en el mapa. Buscando en YouTube…</p></div>`;
      ytT = setTimeout(() => ytAuto(raw), 450);
    } else if (t.length > 1) {
      sugItems.push({ k: "yt" });
      h += optHTML(dotHTML("#ff3b3b"), `Buscar «${esc(raw)}» en YouTube`, "Para canciones que no están en el mapa");
    }
  }
  $("sug").innerHTML = h;
  $("sug").hidden = false;
  $("q").setAttribute("aria-expanded", "true");
  sugI = -1;
  if ($("recentClr"))
    $("recentClr").onclick = () => {
      recent = [];
      store.set("gm-recent", recent);
      showSug();
    };
}
const hideSug = () => {
  clearTimeout(ytT);
  $("sug").hidden = true;
  $("q").setAttribute("aria-expanded", "false");
};
const pickSug = (i) => {
  const it = sugItems[i];
  hideSug();
  if (!it) return;
  if (it.k === "q") applyQ($("q").value);
  else if (it.k === "r") {
    $("q").value = it.v;
    applyQ(it.v);
  } else if (it.k === "yt") liveSearch($("q").value);
  else if (it.k === "lv") {
    remember($("q").value);
    playQueue(it.ids, it.id);
    markList();
  } else if (it.k === "a" || it.k === "ag") {
    pickLib(it);
  } else if (it.k === "s") {
    $("q").value = it.v;
    applyQ(it.v);
  } else if (it.k === "c") {
    $("q").value = CITIES[it.v][0];
    applyQ(CITIES[it.v][0]);
  }
};
// abre un artista o una canción de la biblioteca (sugerencias y respaldo del buscador)
function pickLib(it) {
  $("learn").hidden = true;
  if (it.k === "a") {
    const d = DATA.find((x) => x.id === it.id);
    if (!d) return;
    $("q").value = d.art;
    remember(d.art);
    goGenre(d.gen);
    openCard(d.id);
  } else {
    $("q").value = it.v;
    remember(it.v);
    goGenre(it.g);
    ensureGenre(it.g).then(() => applyQ(it.v));
  }
}
$("q").addEventListener("focus", showSug);
// la lista de artistas de toda la biblioteca se descarga recién cuando se escribe
// se espera una pausa corta al escribir para no recalcular con cada letra
let sugT = 0;
$("q").addEventListener("input", () => {
  // la lista que se ve ya no corresponde al texto: Enter no debe elegir una fila vieja
  sugI = -1;
  clearTimeout(sugT);
  sugT = setTimeout(showSug, 70);
  if ($("q").value.trim().length > 1) loadArtists();
});
// tecla / para ir al buscador desde cualquier parte (salvo mientras se escribe en otro campo)
document.addEventListener("keydown", (e) => {
  if (e.key !== "/" || e.ctrlKey || e.metaKey || e.altKey) return;
  const a = document.activeElement;
  if (a && (a.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName))) return;
  e.preventDefault();
  $("q").focus();
  $("q").select();
});
$("q").addEventListener("keydown", (e) => {
  const opts = [...$("sug").querySelectorAll(".opt")];
  if (e.key === "ArrowDown" || e.key === "ArrowUp") {
    e.preventDefault();
    if (!opts.length) return;
    sugI = (sugI + (e.key === "ArrowDown" ? 1 : -1) + opts.length) % opts.length;
    opts.forEach((o, j) => o.setAttribute("aria-selected", j === sugI));
    opts[sugI].scrollIntoView({ block: "nearest" });
  } else if (e.key === "Enter") {
    e.preventDefault();
    clearTimeout(sugT);
    if (sugI >= 0) pickSug(+opts[sugI].dataset.i);
    else if ($("q").value.trim()) {
      hideSug();
      applyQ($("q").value);
    }
  } else if (e.key === "Escape" && !$("sug").hidden) {
    hideSug();
    e.preventDefault(); // ya se usó: no cierra además otra vista
  }
});
$("sug").addEventListener("mousedown", (e) => e.preventDefault());
$("sug").addEventListener("click", (e) => {
  const tip = e.target.closest("[data-tip]");
  if (tip) {
    $("q").value = tip.dataset.tip;
    hideSug();
    applyQ(tip.dataset.tip);
    return;
  }
  const o = e.target.closest(".opt");
  if (o) pickSug(+o.dataset.i);
});
$("q").addEventListener("blur", () => setTimeout(hideSug, 150));

/* GLOBMUSIC Plus y lista de espera (src/ui/member.js) */
setupMember($);
setupTheme($("themeBtn"));
setupNews($, {
  search: (t) => {
    $("q").value = t;
    applyQ(t);
  },
  artists: () => IND,
  goArtist: (s) => goArtist(s),
});

// próximos eventos de un artista de GLOBMUSIC, para su ficha (con entradas y cómo llegar)
function indEvents(s) {
  const t = new Date(),
    today = `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, "0")}-${String(t.getDate()).padStart(2, "0")}`;
  const evs = upcoming(IND.find((a) => a.s === s)?.e, today).slice(0, 3);
  if (!evs.length) return "";
  return `<div class="mb-3.5 rounded-md border border-edge bg-deep px-3 py-2.5"><p class="mt-0 mb-1.5 font-mono text-xs tracking-wide text-dim uppercase">Próximos eventos</p>${evs
    .map(
      (e) =>
        `<div class="flex flex-wrap items-baseline gap-x-3 gap-y-1 border-t border-edge py-2 text-sm first-of-type:border-t-0"><b class="tabular-nums">${esc(e.date.split("-").reverse().join("-"))}</b><span class="min-w-0 flex-1">${esc(e.title)} · ${esc(e.venue)}, ${esc(e.city)}${e.price ? ` · ${esc(e.price)}` : ""}</span>${e.tickets ? `<a class="font-bold text-neon-ink" href="${esc(e.tickets)}" target="_blank" rel="noopener noreferrer">Entradas</a>` : ""}<a class="text-ink" href="${esc(gmapsUrl({ q: [e.venue, e.city, e.country].filter(Boolean).join(", ") }))}" target="_blank" rel="noopener noreferrer">Cómo llegar</a></div>`,
    )
    .join("")}</div>`;
}

/* Artistas de GLOBMUSIC (membresía de artistas): sus canciones entran al mapa en su ciudad, con
   pin destacado. Los perfiles los revisa el equipo antes de publicarse (api/artistas.mjs). */
function goArtist(slugA) {
  const a = IND.find((x) => x.s === slugA);
  if (!a) return false;
  if ($("start").open) $("start").close();
  if (state.gen !== a.g) {
    stopAll();
    state.gen = a.g;
    state.sub = "";
    state.allSubs = false;
    syncUrl(true);
  }
  pickCity("ind-" + a.s);
  openCard(INDDATA.find((d) => d.ind === a.s)?.id);
  return true;
}
fetch("/api/artistas")
  .then((r) => (r.ok ? r.json() : null))
  .then((j) => {
    IND = (j?.artists || []).filter((a) => okArtist(a) && GEN[a.g]);
    if (!IND.length) return;
    INDDATA = [];
    for (const a of IND) {
      const k = "ind-" + a.s;
      CITIES[k] = [a.c, a.p, a.lat, a.lng, 0];
      INDCITY.add(k);
      a.t.forEach((t, i) =>
        INDDATA.push({
          id: `i${a.s}-${i}`,
          art: a.n,
          obra: t.t,
          song: t.t,
          year: t.yr || 0,
          city: k,
          gen: a.g,
          sub: a.sub || GEN[a.g].n,
          esc: "",
          yt: t.y,
          ind: a.s,
        }),
      );
    }
    build();
    refreshIndexes();
    render();
    const want = new URLSearchParams(location.search).get("artista");
    if (want) goArtist(want);
  })
  .catch(() => {});

/* biblioteca mundial: la arma cada semana .github/workflows/data.yml y cada publicación la descarga (scripts/fetch-data.mjs) */
let SUBIDX = new Map();
function refreshIndexes() {
  SUBIDX = new Map();
  for (const d of DATA) {
    for (const k of [d.sub, "#" + d.gen]) {
      if (!SUBIDX.has(k)) SUBIDX.set(k, []);
      SUBIDX.get(k).push(d);
    }
  }
  subsByLen = subsByLength(GEN);
  cityByLen = Object.entries(CITIES)
    .filter(([k, c]) => c[0] !== c[1] && !k.startsWith("ind-"))
    .sort((a, b) => (b[0][0] !== "p") - (a[0][0] !== "p") || b[1][0].length - a[1][0].length);
}
// Al abrir se descarga solo data/index.json (países y conteos). Cada género se descarga al elegirlo
// (data/g/<n>.json) y se suma a lo ya descargado. Los archivos los escribe scripts/lib/write-data.mjs.
const getJSON = (u) =>
  fetch(u).then((r) => {
    if (!r.ok) throw new Error(r.status);
    return r.json();
  });
let pillT = 0;
const pill = (txt, ms) => {
  clearTimeout(pillT);
  $("loadTxt").textContent = txt;
  $("loadPill").hidden = false;
  if (ms) pillT = setTimeout(() => ($("loadPill").hidden = true), ms);
};
const indexP = getJSON("data/index.json")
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
// Las demás partes del género (data/g/<n>-<i>.json) llegan después, de a una, sin hacer esperar:
// la primera ya se puede escuchar mientras tanto.
async function loadParts(g, n, ix) {
  for (let i = 1; i < n; i++) {
    let w;
    try {
      w = await getJSON(`data/g/${g}-${i}.json`);
    } catch {
      return;
    }
    mergeGenre(g, w, ix, i);
  }
  if (n > 1) pill(`${GEN[g].n}: ${fmtN(WORLDG[g].length)} temas de la biblioteca mundial`, 4000);
}
function ensureGenre(g) {
  if (g < 0) return Promise.resolve();
  if (GLOAD.has(g)) return GLOAD.get(g);
  pill(`Cargando ${GEN[g].n}…`);
  const p = Promise.all([indexP, getJSON(`data/g/${g}.json`)])
    .then(([ix, w]) => {
      if (!ix) throw new Error("sin índice");
      mergeGenre(g, w, ix);
      pill(`${GEN[g].n}: ${fmtN(WORLDG[g].length)} temas de la biblioteca mundial`, 4000);
      loadParts(g, w.parts || 1, ix);
    })
    .catch(() => pill(`No pudimos cargar ${GEN[g].n}: por ahora suenan solo las fichas curadas.`, 9000))
    .finally(() => LOADED.add(g));
  GLOAD.set(g, p);
  return p;
}
// Las columnas del archivo las lee src/lib/format.js (decodeGenre); aquí solo se arman las fichas de la app.
function mergeGenre(g, w, ix, part = 0) {
  const lib = decodeGenre(w, ix.countries);
  // cada lugar guarda su índice global: la clave es la misma en todos los géneros
  // 5.º dato: 1 si el lugar es el país entero (Wikidata no tiene la ciudad del artista)
  for (const p of lib.places) CITIES[p.key] = [p.name, p.country, p.lat, p.lon, p.whole ? 1 : 0];
  const have = new Set(DATA.map((d) => d.yt).filter(Boolean)),
    subOf = (s) => (s !== null && !isNotMusic(s) ? s : GEN[g].n),
    out = [];
  for (const x of lib.songs) {
    if (have.has(x.yt)) {
      if (x.qid) CURWD.set(x.yt, x.qid);
      continue;
    }
    // las canciones de MusicBrainz no tienen código de Wikidata: su clave es el video
    out.push({
      id: x.qid || "y" + x.yt,
      art: x.art,
      obra: x.title,
      song: x.title,
      year: x.year,
      city: x.place,
      gen: g,
      sub: subOf(x.sub),
      esc: "",
      yt: x.yt,
      wd: x.qid || undefined,
      mb: !x.qid,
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
      id: "c" + (x.qid || x.ch),
      art: x.art,
      obra: x.art,
      song: x.art,
      year: 0,
      city: x.place,
      gen: g,
      sub: subOf(x.sub),
      esc: "",
      ch: x.ch,
      wd: x.qid || undefined,
      mb: !x.qid,
    });
    CHBY.set(normA(x.art), x.ch);
  }
  if (lib.subRoot) for (const [s, r] of lib.subRoot) SUBROOT.set(s, r);
  WORLDG[g] = part ? WORLDG[g].concat(out) : out;
  WORLD = WORLDG.flat();
  build();
  // los subgéneros más usados del género (en su primera parte) se suman al vocabulario del buscador
  if (!part) {
    const cnt = new Map();
    for (const d of out) if (d.sub !== GEN[g].n) cnt.set(d.sub, (cnt.get(d.sub) || 0) + 1);
    const mine = [...cnt]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 14)
      .map(([k]) => k);
    GEN[g].s = [...new Set([...GEN[g].s, ...mine])];
  }
  refreshIndexes();
  fillCountries();
  drawStats();
  render();
  if ($("start").open) drawStart();
}
// artistas de toda la biblioteca, para el buscador: se descarga la primera vez que se usa
let artsP = null;
function loadArtists() {
  if (!artsP)
    artsP = getJSON("data/artists.json")
      .then((j) => {
        ARTS = decodeArtists(j).map((a) => [a.name, norm(a.name), a.bits, a.main]);
        // si las sugerencias están abiertas, se actualizan con los artistas de toda la biblioteca
        // (si ya se buscó con Enter, no se vuelven a abrir)
        if (document.activeElement === $("q") && $("q").value && !$("sug").hidden) showSug();
      })
      .catch(() => (artsP = null));
  return artsP;
}
// género de un artista: el elegido si el artista está en él; si no, donde tiene más fichas
const genOfArt = (a) => (state.gen >= 0 && a[2] & (1 << state.gen) ? state.gen : (a[3] ?? 0));
const findArtist = (t) => {
  if (!ARTS || t.length < 3) return null;
  const a = rank(t, ARTS, (x) => x[1], { max: 1, fuzzy: typoOk(t) })[0];
  return a ? { name: a[0], g: genOfArt(a) } : null;
};
// cambia de género sin abrir la pantalla de inicio (búsqueda, sugerencias)
function goGenre(g) {
  if (g === state.gen) return;
  stopAll();
  state.gen = g;
  state.sub = "";
  state.allSubs = false;
  state.focus = "";
  syncUrl(true);
  showList();
  render();
}
/* pantalla de inicio: elegir un género. El género y el subgénero quedan en la URL (?g=…&s=…) */
function syncUrl(push) {
  const u = new URL(location.href);
  u.searchParams.delete("g");
  u.searchParams.delete("s");
  u.searchParams.delete("l");
  if (state.gen >= 0) u.searchParams.set("g", slug(GEN[state.gen].n));
  if (state.gen >= 0 && state.sub) u.searchParams.set("s", state.sub);
  // el lustro del mapa (?l=1995, o ?l=sf para los temas sin fecha)
  const l = state.lk || (luI >= 0 ? (state.nd ? SF : String(state.y0)) : "");
  if (state.gen >= 0 && l) u.searchParams.set("l", l);
  if (u.href !== location.href) history[push ? "pushState" : "replaceState"](null, "", u);
}
const fromUrl = () => {
  const q = new URLSearchParams(location.search),
    g = GEN.findIndex((x) => slug(x.n) === q.get("g"));
  const l = q.get("l") || "";
  return { g, s: g >= 0 ? (q.get("s") || "").slice(0, 120) : "", l: /^(\d{3,4}|sf)$/.test(l) ? l : "" };
};
// tarjeta de cada género en la pantalla de inicio (clases de Tailwind; --c es el color del género)
const GCARD =
  "gcard relative flex min-h-24 cursor-pointer flex-col items-start gap-1 overflow-hidden rounded-md border border-edge bg-panel px-3.5 pt-4 pb-3 text-left text-ink transition before:absolute before:inset-x-0 before:top-0 before:h-0.5 before:bg-(--c) hover:border-(--c) hover:bg-raise focus-visible:border-(--c) aria-[current=true]:border-(--c) aria-[current=true]:shadow-[0_0_0_1px_var(--c)] max-[600px]:min-h-[70px] max-[600px]:px-[11px] max-[600px]:pt-3 max-[600px]:pb-2.5";
function drawStart() {
  const cnt = GEN.map(() => 0);
  if (INDEX) INDEX.counts.forEach((c, i) => (cnt[i] = c.songs + c.albums + c.chans));
  else for (const d of DATA) cnt[d.gen]++;
  $("startGrid").innerHTML = GEN.map(
    (g, i) =>
      `<button class="${GCARD}" type="button" data-g="${i}" style="--c:${g.c}"${state.gen === i ? ' aria-current="true"' : ""}><b class="flex items-center gap-2 text-[17px] font-semibold max-[600px]:text-[15px]"><i class="size-3 flex-none rounded-full bg-(--c)"></i>${esc(g.n)}</b><small class="font-mono text-[13px] text-dim">${fmtN(cnt[i])} ${cnt[i] === 1 ? "tema" : "temas"}</small>${DESC[g.n] ? `<span class="text-[13px] leading-snug text-dim max-[600px]:hidden">${esc(DESC[g.n])}</span>` : ""}</button>`,
  ).join("");
  $("startHint").textContent = INDEX
    ? ""
    : "Cargando la biblioteca mundial: los números van a crecer en unos segundos.";
}
function openStart() {
  drawStart();
  $("start").querySelector(".dlg-x").hidden = state.gen < 0;
  if (!$("start").open) $("start").showModal();
  const cur = $("startGrid").querySelector('[aria-current="true"]');
  if (cur) cur.focus();
}
// sin género elegido no se puede cerrar: es la entrada a la app
$("start").addEventListener("cancel", (e) => {
  if (state.gen < 0) e.preventDefault();
});
$("startGrid").addEventListener("click", (e) => {
  const b = e.target.closest(".gcard");
  if (!b) return;
  const g = +b.dataset.g;
  $("start").close();
  if (g === state.gen) return;
  stopAll();
  state.gen = g;
  state.sub = "";
  state.allSubs = false;
  state.focus = "";
  $("q").value = "";
  $("learn").hidden = true;
  syncUrl(true);
  showList();
  render();
});
addEventListener("popstate", () => {
  const { g, s, l } = fromUrl();
  stopAll();
  state.gen = g;
  state.sub = s;
  state.lk = l;
  state.focus = "";
  showList();
  render();
  if (g < 0) openStart();
  else if ($("start").open) $("start").close();
});
/* Vistas que se cierran (src/ui/views.js): Escape cierra la de más arriba y el logo, todas. */
registerView({ name: "sugerencias", order: 90, isOpen: () => !$("sug").hidden, close: hideSug });
registerView({ name: "calles", order: 80, isOpen: () => street.isOpen(), close: () => street.exit() });
registerView({ name: "ficha", order: 60, isOpen: () => !$("card").hidden, close: closeCard });
registerView({
  name: "búsqueda",
  order: 50,
  isOpen: () => !$("learn").hidden,
  close: () => ($("learn").hidden = true),
});
registerView({ name: "viaje guiado", order: 40, isOpen: () => !!tourT, close: stopTour });
registerView({ name: "recorrido de lustros", order: 35, isOpen: () => !!yearsT, close: stopYears });
registerView({ name: "lugar", order: 20, isOpen: () => !!state.focus, close: clearFocus });
setupEscape();

/* Logo: volver al inicio desde cualquier vista. Cierra diálogos, ficha, búsqueda y calles, quita los
   filtros (subgénero, lugar, búsqueda), vuelve al lustro con más temas del género y lleva el globo a su
   vista inicial. La música que suena sigue sonando; sin género elegido, abre la pantalla de inicio. */
function goHome() {
  closeAll();
  stopAll();
  hideSug();
  $("q").value = "";
  $("learn").hidden = true;
  state.sub = "";
  state.allSubs = false;
  state.country = "";
  state.focus = "";
  state.open = "";
  state.lk = "";
  luAuto = true;
  $("country").value = "";
  preFocusZoom = 0;
  showList();
  render();
  syncUrl();
  flyTo([-70.67, -33.45], 1.3);
  document.querySelector("aside")?.scrollTo({ top: 0, behavior: RM ? "auto" : "smooth" });
  if (state.gen < 0) openStart();
}
$("home").onclick = goHome;

({ g: state.gen, s: state.sub, l: state.lk } = fromUrl());
refreshIndexes();
sunTick();
render();
if (state.gen < 0) openStart();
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
