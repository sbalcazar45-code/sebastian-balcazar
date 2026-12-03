// Panel "Sonidos para crear": canciones del estilo para escuchar y búsquedas de sonidos libres
// en Freesound, más la lista de bibliotecas de sonidos. Lo abre el botón de la cabecera y el de la ficha.
import { GEN } from "../data/genres.js";
import { CITIES } from "../data/places.js";
import { LIBS, SND_GEN, SND_SUB } from "../data/sounds.js";
import { esc } from "../lib/util.js";

export const freesoundUrl = (q) => "https://freesound.org/search/?q=" + encodeURIComponent(q);

// Palabras para buscar sonidos de un estilo, como [español, inglés], sin repetir la inglesa:
// primero las del subgénero elegido, después las de todos los subgéneros del género y al final las del género.
export function soundKeywords(gen, sub, max = 9) {
  const seen = new Set(),
    kw = [];
  for (const [es, en] of [...(SND_SUB[sub] || []), ...GEN[gen].s.flatMap((s) => SND_SUB[s] || []), ...SND_GEN[gen]])
    if (!seen.has(en)) {
      seen.add(en);
      kw.push([es, en]);
    }
  return kw.slice(0, max);
}

/**
 * Conecta el panel con la app y devuelve openSounds().
 * app: { $, state, getData() (DATA cambia al descargar géneros), loaded (géneros ya descargados),
 *        ensureGenre(g), stopAll(), playQueue(ids, inicio), playIcon (svg del botón play) }
 */
export function setupSounds(app) {
  const { $, state } = app;
  let mode = "music",
    gen = 0,
    sub = "",
    pool = [];

  function draw() {
    document.querySelectorAll("#sounds .mode").forEach((b) => b.setAttribute("aria-selected", b.dataset.mode === mode));
    $("gpick").innerHTML = GEN.map(
      (g, i) =>
        `<button class="gbtn" type="button" style="--c:${g.c}" data-g="${i}" aria-pressed="${i === gen}"><i></i>${esc(g.n)}</button>`,
    ).join("");
    const c = GEN[gen].c;
    let tiles;
    if (mode === "music") {
      const list = app
        .getData()
        .filter((d) => d.gen === gen)
        .sort((a, b) => (b.sub === sub) - (a.sub === sub) || a.year - b.year)
        .slice(0, 9);
      pool = list.map((d) => d.id);
      tiles = list.map(
        (d) =>
          `<button class="tile" type="button" style="--c:${c}" data-play="${d.id}"><span class="pbtn">${app.playIcon}</span><span><b>${esc(d.song || d.obra)}</b><small>${esc(d.art)}, ${esc(CITIES[d.city][0])}${d.year ? " " + d.year : ""}</small></span></button>`,
      );
      $("hint").textContent =
        "Toca una tarjeta y suena aquí mismo, en el reproductor de la app. Después siguen las demás de este estilo.";
    } else {
      tiles = soundKeywords(gen, sub).map(
        ([es, en]) =>
          `<a class="tile" style="--c:${c}" href="${freesoundUrl(en)}" target="_blank" rel="noopener"><span class="pbtn">${app.playIcon}</span><span><b>${esc(es[0].toUpperCase() + es.slice(1))}</b><small>Abrir en Freesound</small></span></a>`,
      );
      $("hint").textContent =
        "Cada tarjeta abre una búsqueda en Freesound, en otra pestaña. Ahí escuchas, revisas la licencia de cada sonido y lo descargas desde Freesound.";
    }
    $("tiles").innerHTML = tiles.join("") || `<p>No hay fichas de este estilo todavía.</p>`;
  }

  // abre en el estilo de la ficha abierta o, si no hay, en el del género elegido
  const openSounds = () => {
    const d = state.open && app.getData().find((x) => x.id === state.open);
    if (d) {
      gen = d.gen;
      sub = d.sub;
    } else if (state.gen >= 0) {
      gen = state.gen;
      sub = state.sub;
    } else {
      sub = "";
    }
    $("sndLibs").innerHTML = LIBS.map(
      (l) =>
        `<div class="flex flex-col gap-1.5 rounded-[14px] border-[1.5px] border-edge bg-deep px-4 py-3.5"><span class="self-start rounded-md border border-edge bg-panel px-2 py-px font-mono text-xs font-bold tracking-tight">${esc(l.t)}</span><b class="text-[17px]">${esc(l.n)}</b><p class="m-0 text-sm">${esc(l.d)}</p><p class="m-0 text-[13px] text-dim">Licencia: ${esc(l.l)}</p><a class="mt-auto self-start text-sm font-bold text-neon-ink" href="${l.u}" target="_blank" rel="noopener">Abrir ${esc(l.n)}</a></div>`,
    ).join("");
    draw();
    $("sounds").showModal();
  };

  $("openSounds").onclick = openSounds;
  document.querySelector("#sounds .modes").addEventListener("click", (e) => {
    const b = e.target.closest(".mode");
    if (!b) return;
    mode = b.dataset.mode;
    draw();
  });
  $("tiles").addEventListener("click", (e) => {
    const b = e.target.closest("[data-play]");
    if (!b) return;
    $("sounds").close();
    app.stopAll();
    app.playQueue(pool, b.dataset.play);
  });
  $("gpick").addEventListener("click", (e) => {
    const b = e.target.closest(".gbtn");
    if (!b) return;
    gen = +b.dataset.g;
    sub = "";
    draw();
    if (!app.loaded.has(gen)) app.ensureGenre(gen).then(() => $("sounds").open && draw());
  });
  return openSounds;
}
