// GLOBMUSIC: la app (globo, filtros, lista, ficha, reproductor, búsqueda y panel de sonidos).
import * as d3 from "d3";
import { CITIES, NUM2ES, ACT_A3 } from "./data/places.js";
import { GEN, DESC } from "./data/genres.js";
import { CURATED } from "./data/curated.js";
import { Y0, Y1, baseMatch as matchYearsCountry, isFiltered, whyText, orderItems } from "./lib/filters.js";
import { lustros, pickLustro, stepLustro, keyOf, lustroTxt, SF } from "./lib/lustros.js";
import { rank } from "./lib/rank.js";
import { OK_HOSTS, store, esc, norm, normA, fmtN } from "./lib/util.js";
import { gmapsUrl } from "./lib/maps.js";
import { okArtist, upcoming } from "./lib/artists.js";

import { setupSounds } from "./ui/sounds.js";
import { registerView, closeAll, setupDialogs, setupEscape } from "./ui/views.js";
import { app, share } from "./app/ctx.js";
import { setupSearch } from "./app/search-ui.js";
import { setupGlobe } from "./app/globe.js";
import { setupCard } from "./app/card.js";
import { setupPlayer } from "./app/player.js";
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
            on = d.id === globe.nowId;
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
  globe.lastShown = shown.map((d) => d.id);
  drawPlayAll(shown);
  shownObjs = shown;
  listLim = 120;
  drawList();
  setData(all);
};

/* El globo: proyección, Tierra, cielo, etiquetas, pines, conexiones, zoom, calles y vuelo a un lugar. (src/app/globe.js) */
for (const [k, [get, set]] of Object.entries({
  INDCITY: [() => INDCITY],
  RM: [() => RM],
  byId: [() => byId],
  countries: [() => countries],
  countryOf: [() => countryOf],
  filtered: [() => filtered],
  player: [() => player],
  render: [() => render],
  showList: [() => showList],
  state: [() => state],
  stopTour: [() => stopTour],
  stopYears: [() => stopYears],
}))
  if (!Object.hasOwn(app, k)) Object.defineProperty(app, k, { get, set, enumerable: true });
// auto, connTo, lastShown, nowCity, nowId, preFocusZoom y zoom cambian: se leen siempre desde globe
const globe = setupGlobe(app);
const { flyTo, paintPins, pickCity, proj, setData, size, stopAll, street, sunTick } = globe;
/* Reproductor: el reproductor oficial de YouTube dentro de la app (antes en src/main.js): cola, (src/app/player.js) */
share({
  DATA: [() => DATA],
  IDX: [() => IDX],
  NOWTAG: [() => NOWTAG],
  SUBIDX: [() => SUBIDX],
  connTo: [() => globe.connTo, (v) => (globe.connTo = v)],
  countryOf: [() => countryOf],
  filtered: [() => filtered],
  flyTo: [() => flyTo],
  lastShown: [() => globe.lastShown],
  links: [() => links],
  nowCity: [() => globe.nowCity, (v) => (globe.nowCity = v)],
  nowId: [() => globe.nowId, (v) => (globe.nowId = v)],
  paintPins: [() => paintPins],
  showCovers: [() => showCovers],
  size: [() => size],
  state: [() => state],
  stopAll: [() => stopAll],
  zoom: [() => globe.zoom],
});
// mode, qi y queue cambian con cada tema: se leen siempre desde player (getters)
const player = setupPlayer(app);
const {
  BAD,
  EQ,
  LIVE,
  PLAY,
  YT_OK,
  askYouTube,
  byId,
  connsOf,
  drawPlayAll,
  markList,
  openHifi,
  playPreview,
  playQueue,
  repUrl,
  startJourney,
  vid,
  ytUrl,
} = player;
/* La ficha de un tema: abrirla y cerrarla, sus detalles (YouTube, enlaces, artista) y los clics de la lista. (src/app/card.js) */
share({
  DATA: [() => DATA],
  RM: [() => RM],
  TW: [() => TW],
  connsOf: [() => connsOf],
  countryOf: [() => countryOf],
  drawList: [() => drawList],
  filtered: [() => filtered],
  flyTo: [() => flyTo],
  indEvents: [() => indEvents],
  lastShown: [() => globe.lastShown],
  links: [() => links],
  listLim: [() => listLim, (v) => (listLim = v)],
  nowId: [() => globe.nowId],
  openHifi: [() => openHifi],
  openSounds: [() => openSounds],
  playQueue: [() => playQueue],
  relRow: [() => relRow],
  render: [() => render],
  repUrl: [() => repUrl],
  startJourney: [() => startJourney],
  state: [() => state],
  stopAll: [() => stopAll],
  stopTour: [() => stopTour],
  vid: [() => vid],
  why: [() => why],
  yearTxt: [() => yearTxt],
  ytUrl: [() => ytUrl],
  zoom: [() => globe.zoom],
});
const { closeCard, openCard, showList } = setupCard(app);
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
    globe.auto = false;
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
  if (globe.preFocusZoom && globe.preFocusZoom < globe.zoom) flyTo([-r[0], -r[1]], globe.preFocusZoom);
  globe.preFocusZoom = 0;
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

/* friendly search (src/app/search-ui.js) */
// Lo que el buscador lee de main.js, siempre al día (getters: DATA se rearma con cada género)
share({
  state: [() => state],
  DATA: [() => DATA],
  ARTS: [() => ARTS],
  LOADED: [() => LOADED],
  zoom: [() => globe.zoom],
  countries: [() => countries],
  IDX: [() => IDX],
  LIVE: [() => LIVE],
  BLOCK: [() => BLOCK],
  BAD: [() => BAD],
  RM: [() => RM],
  YT_OK: [() => YT_OK],
  goGenre: [() => goGenre],
  ensureGenre: [() => ensureGenre],
  playQueue: [() => playQueue],
  openCard: [() => openCard],
  markList: [() => markList],
  loadArtists: [() => loadArtists],
  genOfArt: [() => genOfArt],
  syncUrl: [() => syncUrl],
  stopAll: [() => stopAll],
  showList: [() => showList],
  render: [() => render],
  playPreview: [() => playPreview],
  match: [() => match],
  flyTo: [() => flyTo],
  findArtist: [() => findArtist],
  askYouTube: [() => askYouTube],
});
const { applyQ, hideSug, showSug, showCovers, typoOk, refreshVocab } = setupSearch(app);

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
  refreshVocab();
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
  globe.preFocusZoom = 0;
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
