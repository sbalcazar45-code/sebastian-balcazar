// Filtros: país, años, orden y los subgéneros del género elegido, en ramas (src/lib/subgenres.js).
import { CITIES } from "../data/places.js";
import { GEN } from "../data/genres.js";
import { Y0, Y1, baseMatch as matchYearsCountry, isFiltered, whyText, orderItems } from "../lib/filters.js";
import { store, esc, fmtN } from "../lib/util.js";
import { buildTree, nice } from "../lib/subgenres.js";
import { $, state, countryOf } from "./core.js";
import { FW, chipHTML } from "./markup.js";
import { DATA, dataVer, SUBROOT } from "./library.js";
import { render, showList } from "./list.js";
import { stopAll, stopYears } from "./modes.js";
import { openStart, syncUrl } from "./start.js";

export let countries = [];
export const fillCountries = () => {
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

/* filtering */
export const baseMatch = (d) => matchYearsCountry(d, state, countryOf);
let treeCache = { key: "", t: null },
  selCache = { key: "", s: null };
export const treeOf = (g) => {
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
export const rootOfSub = (t, s) =>
  t.roots.includes(s) ? s : t.roots.find((r) => (t.kids.get(r) || []).includes(s)) || "";
const genMatch = (d) => {
  if (state.gen < 0) return true;
  if (d.gen !== state.gen) return false;
  const s = selSubs();
  return !s || s.has(d.sub);
};
export const match = (d) => baseMatch(d) && genMatch(d);
export const filtered = () => isFiltered(state);
export const why = (d) => whyText(d, state);
let rndSeed = Math.random();
export const order = (arr) => orderItems(arr, state.sort, countryOf, rndSeed);

const SUB_LIM = 12;
export const renderChips = () => {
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
    `<span class="inline-flex items-center gap-2 text-lg font-extrabold"><i class="size-3.5 flex-none rounded-full bg-(--c) shadow-[0_0_8px_var(--c)]"></i>${esc(G.n)} <small class="font-mono text-[13px] font-semibold tracking-tight text-dim">${fmtN(pool.length)}</small></span>` +
    `<button class="linkbtn" type="button" id="changeGen">Cambiar género</button>`;
  const cnt = new Map();
  for (const d of pool) {
    const nd = t.nodeOf.get(d.sub);
    if (nd) cnt.set(nd, (cnt.get(nd) || 0) + 1);
  }
  const n = (nd) => cnt.get(nd) || 0;
  const tot = (r) => n(r) + (t.kids.get(r) || []).reduce((a, k) => a + n(k), 0);
  const chip = (nd, num) =>
    chipHTML(nice(nd), G.c, `data-s="${esc(nd)}"`, state.sub === nd, fmtN(num), !num && state.sub !== nd);
  const selRoot = state.sub ? rootOfSub(t, state.sub) : "";
  const roots = t.roots.filter((r) => tot(r) || r === selRoot).sort((a, b) => tot(b) - tot(a));
  let shown = state.allSubs ? roots : roots.slice(0, SUB_LIM);
  if (selRoot && !shown.includes(selRoot)) shown = [...shown, selRoot];
  let h = "";
  if (roots.length)
    h += `<div class="${FW.subs}" style="--c:${G.c}"><p class="${FW.subsP}">Subgéneros de ${esc(G.n)}</p><div class="${FW.chips}" role="group" aria-label="Subgéneros">${shown.map((r) => chip(r, tot(r))).join("")}${
      roots.length > SUB_LIM
        ? `<button class="linkbtn min-h-10 self-center px-1.5! text-[13px]!" type="button" id="allSubs" aria-expanded="${state.allSubs}">${state.allSubs ? "Ver menos" : `Ver los ${roots.length}`}</button>`
        : ""
    }</div></div>`;
  const kids = selRoot ? (t.kids.get(selRoot) || []).filter((k) => n(k) || k === state.sub) : [];
  if (kids.length)
    h += `<div class="${FW.subs} ml-3.5" style="--c:${G.c}"><p class="${FW.subsP}">Ramas de ${esc(nice(selRoot))}</p><div class="${FW.chips}" role="group" aria-label="Ramas de ${esc(nice(selRoot))}">${kids.map((k) => chip(k, n(k))).join("")}</div></div>`;
  // subgénero que llegó por la búsqueda o la URL y no está en el árbol (por ejemplo, uno curado)
  if (state.sub && !selRoot) {
    const s = selSubs();
    h += `<div class="${FW.subs}" style="--c:${G.c}"><p class="${FW.subsP}">Subgénero elegido</p><div class="${FW.chips}">${chip(state.sub, pool.filter((d) => s.has(d.sub)).length)}</div></div>`;
  }
  $("subs").innerHTML = h;
};

export const setYears = (a, b) => {
  state.y0 = a;
  state.y1 = b;
  $("y0").value = a;
  $("y1").value = b;
};
const setSub = (s) => {
  stopAll();
  state.sub = s;
  syncUrl();
  showList();
  render();
};

export function initFilters() {
  fillCountries();
  $("sort").value = state.sort;
  document.querySelector(".filters").addEventListener("click", (e) => {
    if (e.target.closest("#changeGen")) return openStart();
    if (e.target.closest("#allSubs")) {
      state.allSubs = !state.allSubs;
      renderChips();
      $("allSubs").focus();
      return;
    }
    const b = e.target.closest(".chip");
    if (!b || b.dataset.s === undefined) return;
    const s = b.dataset.s,
      root = rootOfSub(treeOf(state.gen), s);
    // tocar el elegido lo suelta: una rama hija vuelve a su rama principal, la principal vuelve a todo el género
    setSub(state.sub !== s ? s : root === s ? "" : root);
  });
  $("pulse").addEventListener("click", (e) => {
    const b = e.target.closest(".chip");
    if (b) setSub(b.dataset.ps);
  });
  const yrs = () => {
    stopYears();
    let a = +$("y0").value,
      b = +$("y1").value;
    if (a > b) {
      if (document.activeElement === $("y0")) $("y0").value = a = b;
      else $("y1").value = b = a;
    }
    state.y0 = a;
    state.y1 = b;
    showList();
    render();
  };
  $("y0").oninput = yrs;
  $("y1").oninput = yrs;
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
    setYears(Y0, Y1);
    state.country = "";
    state.focus = "";
    $("country").value = "";
    showList();
    render();
  };
  $("clearFocus").onclick = () => {
    state.focus = "";
    showList();
    render();
  };
}
