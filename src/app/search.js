// Buscador en lenguaje natural («rock de Concepción años 90»): entiende artista, estilo, lugar y
// época (src/lib/search.js), explica cada estilo y sugiere mientras se escribe.
import * as d3 from "d3";
import { CITIES, ADJ } from "../data/places.js";
import { GEN, DESC, FAMSYN } from "../data/genres.js";
import { Y0, Y1 } from "../lib/filters.js";
import { parseQuery } from "../lib/search.js";
import { esc, norm, normA, ini } from "../lib/util.js";
import { $, RM, state } from "./core.js";
import { DATA, IDX, ARTS, LOADED, subsByLen, cityByLen, ensureGenre, loadArtists } from "./library.js";
import { countries, match, setYears } from "./filters.js";
import { render, showList } from "./list.js";
import { flyTo, zoom } from "./globe.js";
import { openCard } from "./card.js";
import { stopAll } from "./modes.js";
import { goGenre, syncUrl } from "./start.js";

const nn = (d) => d._n || (d._n = norm(d.art + " " + d.obra));
// búsqueda con el vocabulario de lo ya descargado
const parseQ = (raw) =>
  parseQuery(raw, {
    subsByLen,
    cityByLen,
    countries,
    adj: ADJ,
    famSyn: FAMSYN,
    findArt: (t) => DATA.find((d) => nn(d).includes(t))?.id,
  });
// género de un artista: el elegido si el artista está en él; si no, donde tiene más fichas
const genOfArt = (a) => (state.gen >= 0 && a[2] & (1 << state.gen) ? state.gen : (a[3] ?? 0));
const findArtist = (t) => {
  if (!ARTS || t.length < 3) return null;
  const a = ARTS.find((x) => x[1] === t) || ARTS.find((x) => x[1].includes(t));
  return a ? { name: a[0], g: genOfArt(a) } : null;
};

function applyQ(raw) {
  const p = parseQ(raw);
  const tg = p.gens.length ? p.gens[0] : -1;
  if (tg >= 0 && !LOADED.has(tg)) {
    ensureGenre(tg).then(() => applyQ(raw));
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
  }
  if (p.art) {
    $("learn").hidden = true;
    const a = IDX.get(p.art);
    if (a && a.gen !== state.gen) goGenre(a.gen);
    openCard(p.art);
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
  setYears(p.y0 || Y0, p.y1 || Y1);
  $("country").value = state.country;
  showList();
  render();
  const bits = [];
  if (p.subs.length) bits.push(`estilo ${p.subs.join(" y ")}`);
  else if (p.gens.length) bits.push(`estilo ${p.gens.map((g) => GEN[g].n).join(" y ")}`);
  if (p.city) bits.push(`lugar ${CITIES[p.city][0]}`);
  else if (p.country) bits.push(`país ${p.country}`);
  if (p.y0) bits.push(`años ${p.y0} a ${p.y1}`);
  const n = DATA.filter(match).filter((d) => !state.focus || d.city === state.focus).length;
  const sk = p.subs[0] || (p.gens.length ? GEN[p.gens[0]].n : ""),
    gi = p.gens[0];
  let html = bits.length
    ? `<p class="font-bold">Entendí: ${esc(bits.join(", "))}. Encontré ${n} ${n === 1 ? "ficha" : "fichas"}.</p>`
    : `<p class="font-bold">No reconocí un artista, estilo, lugar ni época en «${esc(raw)}».</p><p>Prueba con un artista, un estilo (cumbia, tango, rock nacional), un lugar (Lima, Chile) o una década (años 70).</p>`;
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
  $("learn").innerHTML = html;
  $("learn").hidden = false;
  $("undoQ").onclick = () => {
    $("q").value = "";
    $("learn").hidden = true;
    $("reset").click();
  };
  if (p.city) {
    const c = CITIES[p.city];
    flyTo([c[3], c[2]], Math.max(zoom, 2.2));
  }
  $("learn").scrollIntoView({ behavior: RM ? "auto" : "smooth", block: "nearest" });
}

/* sugerencias mientras se escribe */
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
  dot: "mx-[11px] size-3.5 flex-none rounded-full bg-(--c) shadow-[0_0_8px_var(--c)]",
};
function showSug() {
  const raw = $("q").value,
    t = norm(raw);
  sugItems = [];
  let h = "";
  if (!t) {
    h = `<h5 class="${SW.h}">Prueba buscar</h5><div class="flex flex-wrap gap-1.5 px-4 pt-1 pb-2">${TIPS.map((x) => `<button class="min-h-[34px] cursor-pointer rounded-full border-[1.5px] border-edge bg-deep px-3 text-[13.5px] hover:border-neon" type="button" data-tip="${esc(x)}">${esc(x)}</button>`).join("")}</div><h5 class="${SW.h}">Cómo funciona</h5><p class="mx-4 mt-0 mb-2 text-[13.5px] text-dim">Combina artista, estilo, lugar y época en una sola frase. Te contamos qué entendimos y qué es cada estilo.</p>`;
  } else {
    const arts = [];
    for (const d of DATA) {
      if (nn(d).includes(t)) {
        arts.push(d);
        if (arts.length >= 6) break;
      }
    }
    const seen = new Set(arts.map((d) => normA(d.art)));
    const other = [];
    if (ARTS && t.length > 1)
      for (const a of ARTS) {
        if (other.length + arts.length >= 6) break;
        if (a[1].includes(t) && !seen.has(normA(a[0]))) {
          seen.add(normA(a[0]));
          other.push(a);
        }
      }
    const sty = subsByLen
      .filter(([s]) => norm(s).includes(t))
      .slice(0, 3)
      .map(([s, i]) => ({ s, i }))
      .concat(
        GEN.map((g, i) => ({ s: g.n, i }))
          .filter((x) => norm(x.s).includes(t))
          .slice(0, 2),
      );
    const pls = Object.entries(CITIES)
      .filter(([k, c]) => norm(c[0]).includes(t) || norm(c[1]).includes(t))
      .slice(0, 3);
    sugItems.push({ k: "q" });
    h += `<button class="opt" role="option" type="button" data-i="0"><span class="${SW.dot}" style="--c:var(--color-neon)"></span><span><span class="block font-bold">Buscar «${esc(raw)}»</span><span class="block text-[13px] text-dim">Combina todo lo que escribiste</span></span></button>`;
    if (arts.length) {
      h += `<h5 class="${SW.h}">Artistas y obras</h5>`;
      arts.forEach((d) => {
        sugItems.push({ k: "a", id: d.id });
        const g = GEN[d.gen];
        h += `<button class="opt" role="option" type="button" data-i="${sugItems.length - 1}"><span class="av" style="--c:${g.c}">${esc(ini(d.art))}</span><span><span class="block font-bold">${esc(d.art)}</span><span class="block text-[13px] text-dim">${esc(d.song || d.obra)}${d.year ? ", " + d.year : ""}. Estilo: ${esc(d.sub)}, ${esc(CITIES[d.city][0])}</span></span></button>`;
      });
    }
    if (other.length) {
      if (!arts.length) h += `<h5 class="${SW.h}">Artistas y obras</h5>`;
      other.forEach((a) => {
        const g = genOfArt(a);
        sugItems.push({ k: "ag", v: a[0], g });
        h += `<button class="opt" role="option" type="button" data-i="${sugItems.length - 1}"><span class="av" style="--c:${GEN[g].c}">${esc(ini(a[0]))}</span><span><span class="block font-bold">${esc(a[0])}</span><span class="block text-[13px] text-dim">En ${esc(GEN[g].n)}</span></span></button>`;
      });
    }
    if (sty.length) {
      h += `<h5 class="${SW.h}">Estilos</h5>`;
      sty.forEach((x) => {
        sugItems.push({ k: "s", v: x.s });
        h += `<button class="opt" role="option" type="button" data-i="${sugItems.length - 1}"><span class="${SW.dot}" style="--c:${GEN[x.i].c}"></span><span><span class="block font-bold">${esc(x.s)}</span><span class="block text-[13px] text-dim">${esc(DESC[x.s] || "")}</span></span></button>`;
      });
    }
    if (pls.length) {
      h += `<h5 class="${SW.h}">Lugares</h5>`;
      pls.forEach(([k, c]) => {
        const n = DATA.filter((d) => d.city === k).length;
        sugItems.push({ k: "c", v: k });
        h += `<button class="opt" role="option" type="button" data-i="${sugItems.length - 1}"><span class="${SW.dot}" style="--c:#2ee6ff"></span><span><span class="block font-bold">${esc(c[0])}</span><span class="block text-[13px] text-dim">${esc(c[1])}, ${n} ${n === 1 ? "ficha" : "fichas"}</span></span></button>`;
      });
    }
  }
  $("sug").innerHTML = h;
  $("sug").hidden = false;
  $("q").setAttribute("aria-expanded", "true");
  sugI = -1;
}
const hideSug = () => {
  $("sug").hidden = true;
  $("q").setAttribute("aria-expanded", "false");
};
const pickSug = (i) => {
  const it = sugItems[i];
  hideSug();
  if (!it) return;
  if (it.k === "q") applyQ($("q").value);
  else if (it.k === "a") {
    const d = DATA.find((x) => x.id === it.id);
    $("q").value = d.art;
    $("learn").hidden = true;
    goGenre(d.gen);
    openCard(d.id);
  } else if (it.k === "ag") {
    $("q").value = it.v;
    $("learn").hidden = true;
    goGenre(it.g);
    ensureGenre(it.g).then(() => applyQ(it.v));
  } else if (it.k === "s") {
    $("q").value = it.v;
    applyQ(it.v);
  } else if (it.k === "c") {
    $("q").value = CITIES[it.v][0];
    applyQ(CITIES[it.v][0]);
  }
};

export function initSearch() {
  $("q").addEventListener("focus", showSug);
  // la lista de artistas de toda la biblioteca se descarga recién cuando se escribe
  $("q").addEventListener("input", () => {
    showSug();
    if ($("q").value.trim().length > 1)
      loadArtists(() => {
        if (document.activeElement === $("q") && $("q").value) showSug();
      });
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
      if (sugI >= 0) pickSug(+opts[sugI].dataset.i);
      else if ($("q").value.trim()) {
        hideSug();
        applyQ($("q").value);
      }
    } else if (e.key === "Escape") hideSug();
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
}
