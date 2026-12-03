// La lista de resultados y render(), que vuelve a dibujar filtros, lista y globo con el estado actual.
import * as d3 from "d3";
import { CITIES } from "../data/places.js";
import { GEN } from "../data/genres.js";
import { Y0, Y1 } from "../lib/filters.js";
import { esc, fmtN } from "../lib/util.js";
import { nice } from "../lib/subgenres.js";
import { $, state, xtra } from "./core.js";
import { TW, FW, PLAY, EQ, NOWTAG, genText, chipHTML } from "./markup.js";
import { DATA, GLOAD, ensureGenre } from "./library.js";
import { match, filtered, why, order, treeOf, rootOfSub, renderChips } from "./filters.js";
import { setData } from "./globe.js";
import { vid, nowId, drawPlayAll, playQueue } from "./player.js";
import { openCard } from "./card.js";
import { stopAll } from "./modes.js";
import { openSuggest } from "./suggest.js";

// ids de la lista actual, en orden: «Escuchar todo», viaje y la ficha los usan como cola
export let lastShown = [];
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
          return `<div class="${TW.trk}${on ? " on" : ""}" data-id="${d.id}" style="--c:${g.c}">${v ? `<button class="${TW.ip}" type="button" data-id="${d.id}" aria-label="Escuchar ${esc(d.song || d.obra)}, de ${esc(d.art)}">${on ? EQ : PLAY}</button>` : ""}<button class="${TW.itemIn}" type="button" data-id="${d.id}"><span class="${TW.yr}" style="color:${genText(g.c)}">${d.year ? (d.approx ? "c." + d.year : d.year) : "s/f"}</span><span><p class="${TW.it}">${esc(d.song || d.obra)}${on ? NOWTAG : ""}${d.pend ? `<span class="${TW.pend}">Pendiente</span>` : ""}</p><p class="${TW.is}">${esc(d.art)}, ${esc(CITIES[d.city][0])}${xtra(d) ? `. ${esc(xtra(d))}` : ""}</p><span class="${TW.gt}"><i class="${TW.dot}"></i>${esc(d.sub)}</span>${filtered() ? `<p class="${TW.why}">${esc(why(d))}</p>` : ""}</span></button></div>`;
        })
        .join("") +
      (shown.length > listLim
        ? `<button class="${TW.more}" type="button" id="moreRows">Mostrar ${fmtN(Math.min(150, shown.length - listLim))} más, quedan ${fmtN(shown.length - listLim)}</button>`
        : "")
    : `<div class="${TW.empty}"><p><b>No hay fichas para este cruce.</b> Amplía el rango de años, quita un subgénero o elige otro lugar.</p><p>Si conoces música de este lugar y época, súmala.</p><button class="btn" type="button" id="emptySuggest">Sugerir una ficha</button></div>`;
  const es = $("emptySuggest");
  if (es) es.onclick = openSuggest;
  markList();
}

export const render = () => {
  if (state.gen >= 0 && !GLOAD.has(state.gen)) ensureGenre(state.gen);
  const all = DATA.filter(match),
    shown = order(state.focus ? all.filter((d) => d.city === state.focus) : all);
  renderChips();
  $("count").textContent = fmtN(shown.length);
  $("countTxt").textContent = shown.length === 1 ? "resultado" : "resultados";
  $("yrOut").textContent = `${state.y0} a ${state.y1}`;
  $("trk").style.left = ((state.y0 - Y0) / (Y1 - Y0)) * 100 + "%";
  $("trk").style.right = ((Y1 - state.y1) / (Y1 - Y0)) * 100 + "%";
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
    ? `<p class="mt-0 mb-2 font-bold">Subgéneros con más canciones aquí</p><div class="${FW.chips}">${top.map(([sb, n]) => chipHTML(nice(sb), GEN[state.gen].c, `data-ps="${esc(sb)}"`, false, fmtN(n))).join("")}</div>`
    : "";
  lastShown = shown.map((d) => d.id);
  drawPlayAll(shown);
  shownObjs = shown;
  listLim = 120;
  drawList();
  setData(all);
};

// marca en la lista (y en la ficha abierta) lo que está sonando
export function markList() {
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
  const cp = $("cardPlay");
  if (cp && state.open) cp.textContent = state.open === nowId ? "Sonando ahora" : "Escuchar aquí";
}

export const showList = () => {
  $("card").hidden = true;
  $("list").hidden = false;
};

export function initList() {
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
}
