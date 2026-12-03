// Pantalla de inicio: elegir un género. El género y el subgénero quedan en la URL (?g=…&s=…) para
// compartirlos, y atrás y adelante del navegador los recorren.
import { GEN, DESC } from "../data/genres.js";
import { esc, fmtN } from "../lib/util.js";
import { slug } from "../lib/subgenres.js";
import { $, state } from "./core.js";
import { DATA, INDEX } from "./library.js";
import { render, showList } from "./list.js";
import { stopAll } from "./modes.js";

export function syncUrl(push) {
  const u = new URL(location.href);
  u.searchParams.delete("g");
  u.searchParams.delete("s");
  if (state.gen >= 0) u.searchParams.set("g", slug(GEN[state.gen].n));
  if (state.gen >= 0 && state.sub) u.searchParams.set("s", state.sub);
  if (u.href !== location.href) history[push ? "pushState" : "replaceState"](null, "", u);
}
export const fromUrl = () => {
  const q = new URLSearchParams(location.search),
    g = GEN.findIndex((x) => slug(x.n) === q.get("g"));
  return { g, s: g >= 0 ? (q.get("s") || "").slice(0, 120) : "" };
};

// cambia de género sin abrir la pantalla de inicio (búsqueda, sugerencias)
export function goGenre(g) {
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

// tarjeta de cada género en la pantalla de inicio (clases de Tailwind; --c es el color del género)
const GCARD =
  "gcard relative flex min-h-24 cursor-pointer flex-col items-start gap-1 overflow-hidden rounded-xl border border-edge bg-panel px-3.5 pt-4 pb-3 text-left text-ink transition before:absolute before:inset-x-0 before:top-0 before:h-1 before:bg-(--c) before:shadow-[0_0_12px_var(--c)] hover:-translate-y-0.5 hover:border-(--c) hover:bg-[color-mix(in_oklab,var(--c)_10%,var(--color-panel))] hover:shadow-[0_0_24px_-6px_var(--c)] focus-visible:border-(--c) aria-[current=true]:border-(--c) aria-[current=true]:shadow-[0_0_0_1px_var(--c),0_0_24px_-6px_var(--c)] motion-reduce:transition-none motion-reduce:hover:translate-y-0 max-[600px]:min-h-[70px] max-[600px]:px-[11px] max-[600px]:pt-3 max-[600px]:pb-2.5";
export function drawStart() {
  const cnt = GEN.map(() => 0);
  if (INDEX) INDEX.counts.forEach((c, i) => (cnt[i] = c.songs + c.albums + c.chans));
  else for (const d of DATA) cnt[d.gen]++;
  $("startGrid").innerHTML = GEN.map(
    (g, i) =>
      `<button class="${GCARD}" type="button" data-g="${i}" style="--c:${g.c}"${state.gen === i ? ' aria-current="true"' : ""}><b class="flex items-center gap-2 text-[17px] font-semibold max-[600px]:text-[15px]"><i class="size-3 flex-none rounded-full bg-(--c) shadow-[0_0_8px_var(--c)]"></i>${esc(g.n)}</b><small class="font-mono text-[13px] text-dim">${fmtN(cnt[i])} ${cnt[i] === 1 ? "tema" : "temas"}</small>${DESC[g.n] ? `<span class="text-[13px] leading-snug text-dim max-[600px]:hidden">${esc(DESC[g.n])}</span>` : ""}</button>`,
  ).join("");
  $("startHint").textContent = INDEX
    ? ""
    : "Cargando la biblioteca mundial: los números van a crecer en unos segundos.";
}
export function openStart() {
  drawStart();
  if (!$("start").open) $("start").showModal();
  const cur = $("startGrid").querySelector('[aria-current="true"]');
  if (cur) cur.focus();
}

export function initStart() {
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
    const { g, s } = fromUrl();
    stopAll();
    state.gen = g;
    state.sub = s;
    state.focus = "";
    showList();
    render();
    if (g < 0) openStart();
    else if ($("start").open) $("start").close();
  });
}
