// Pantalla de inicio (elegir un género) y el género, subgénero y lustro en la URL.
import { DESC, GEN } from "../data/genres.js";
import { SF } from "../lib/lustros.js";
import { slug } from "../lib/subgenres.js";
import { esc, fmtN } from "../lib/util.js";

const $ = (id) => document.getElementById(id);

export function setupStart(app) {
  /* pantalla de inicio: elegir un género. El género y el subgénero quedan en la URL (?g=…&s=…) */
  function syncUrl(push) {
    const u = new URL(location.href);
    u.searchParams.delete("g");
    u.searchParams.delete("s");
    u.searchParams.delete("l");
    if (app.state.gen >= 0) u.searchParams.set("g", slug(GEN[app.state.gen].n));
    if (app.state.gen >= 0 && app.state.sub) u.searchParams.set("s", app.state.sub);
    // el lustro del mapa (?l=1995, o ?l=sf para los temas sin fecha)
    const l = app.state.lk || (app.luI >= 0 ? (app.state.nd ? SF : String(app.state.y0)) : "");
    if (app.state.gen >= 0 && l) u.searchParams.set("l", l);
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
    if (app.INDEX) app.INDEX.counts.forEach((c, i) => (cnt[i] = c.songs + c.albums + c.chans));
    else for (const d of app.DATA) cnt[d.gen]++;
    // al volver a pintar (llega el índice) el foco se queda en la misma tarjeta
    const had = document.activeElement?.closest?.("#startGrid .gcard")?.dataset.g;
    $("startGrid").innerHTML = GEN.map(
      (g, i) =>
        `<button class="${GCARD}" type="button" data-g="${i}" style="--c:${g.c}"${app.state.gen === i ? ' aria-current="true"' : ""}><b class="flex items-center gap-2 text-[17px] font-semibold max-[600px]:text-[15px]"><i class="size-3 flex-none rounded-full bg-(--c)"></i>${esc(g.n)}</b><small class="font-mono text-[13px] text-dim">${fmtN(cnt[i])} ${cnt[i] === 1 ? "tema" : "temas"}</small>${DESC[g.n] ? `<span class="text-[13px] leading-snug text-dim max-[600px]:hidden">${esc(DESC[g.n])}</span>` : ""}</button>`,
    ).join("");
    $("startHint").textContent = app.INDEX
      ? ""
      : "Cargando la biblioteca mundial: los números van a crecer en unos segundos.";
    if (had !== undefined) $("startGrid").querySelector(`[data-g="${had}"]`)?.focus();
  }
  function openStart() {
    drawStart();
    $("start").querySelector(".dlg-x").hidden = app.state.gen < 0;
    if (!$("start").open) $("start").showModal();
    // el foco va al género elegido o, la primera vez, al primero (no al enlace «Soy artista»)
    const cur = $("startGrid").querySelector('[aria-current="true"]') || $("startGrid").querySelector(".gcard");
    if (cur) cur.focus();
  }
  // sin género elegido no se puede cerrar: es la entrada a la app
  $("start").addEventListener("cancel", (e) => {
    if (app.state.gen < 0) e.preventDefault();
  });
  $("startGrid").addEventListener("click", (e) => {
    const b = e.target.closest(".gcard");
    if (!b) return;
    const g = +b.dataset.g;
    $("start").close();
    if (g === app.state.gen) return;
    app.stopAll();
    app.state.gen = g;
    app.state.sub = "";
    app.state.allSubs = false;
    app.state.focus = "";
    $("q").value = "";
    $("learn").hidden = true;
    syncUrl(true);
    app.showList();
    app.render();
  });
  addEventListener("popstate", () => {
    const { g, s, l } = fromUrl();
    app.stopAll();
    app.state.gen = g;
    app.state.sub = s;
    app.state.lk = l;
    app.state.focus = "";
    app.showList();
    app.render();
    if (g < 0) openStart();
    else if ($("start").open) $("start").close();
  });
  return { drawStart, fromUrl, openStart, syncUrl };
}
