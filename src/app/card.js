// La ficha de una canción, disco o canal. La ficha completa la trae /api/ficha desde Wikidata y
// Wikipedia (compositores, productores, sello, duración…) al abrirla.
import { CITIES } from "../data/places.js";
import { GEN, DESC } from "../data/genres.js";
import { OK_HOSTS, store, esc, ini, ytId } from "../lib/util.js";
import { $, RM, state, countryOf, yearTxt } from "./core.js";
import { TW, relRow } from "./markup.js";
import { DATA, links } from "./library.js";
import { filtered, why } from "./filters.js";
import { lastShown, showList } from "./list.js";
import { flyTo, zoom } from "./globe.js";
import { vid, ytUrl, repUrl, nowId, connsOf, playQueue, startJourney } from "./player.js";
import { stopAll, stopTour } from "./modes.js";

let openSounds = () => {};

export const openCard = (id, fromTour) => {
  const d = DATA.find((x) => x.id === id);
  if (!d) return;
  state.open = id;
  if (!fromTour) stopAll();
  const c = CITIES[d.city],
    g = GEN[d.gen],
    url = links[d.id] || d.url || "",
    q = encodeURIComponent(d.art + " " + d.obra),
    v = vid(d);
  // relacionadas: mismo lugar y mismo género (un género a la vez)
  const rel = DATA.filter((x) => x.id !== d.id && x.city === d.city && x.gen === d.gen).slice(0, 4),
    conn = connsOf(d, 6);
  $("card").style.setProperty("--c", g.c);
  $("card").innerHTML = `<button class="linkbtn" type="button" id="back">Volver a resultados</button>
  <div class="flex items-center gap-3.5"><span class="av size-14! text-xl!" style="--c:${g.c}" aria-hidden="true">${esc(ini(d.art))}</span><div><h2 class="mt-1.5 mb-1 text-[30px] leading-[1.05] font-bold tracking-tight text-balance max-[520px]:text-[26px]">${esc(d.obra)}</h2><p class="mt-0.5 mb-0 text-lg font-semibold">${esc(d.art)}</p></div></div>
  <p class="mt-1.5 mb-3 text-[12.5px] text-dim">La foto oficial aparecerá cuando el artista reclame su ficha.</p>
  ${DESC[d.sub] ? `<p class="mt-0 mb-3.5 border-l-4 border-(--c) pl-2.5 text-sm"><b>${esc(d.sub)}:</b> ${esc(DESC[d.sub])}</p>` : ""}
  <dl class="${TW.dl}"><dt>Año</dt><dd>${yearTxt(d)}${d.approx ? " (dato aproximado)" : ""}</dd><dt>Lugar</dt><dd>${c[4] ? `${esc(c[0])} <small>(ubicación aproximada: solo se conoce el país del artista)</small>` : `${esc(c[0])}, ${esc(c[1])}`}</dd><dt>Género</dt><dd>${esc(g.n)}</dd><dt>Subgénero</dt><dd>${esc(d.sub)}</dd><dt>Escena</dt><dd>${esc(d.esc || "Sin escena asignada")}</dd>${filtered() ? `<dt>Por qué aparece</dt><dd>${esc(why(d))}</dd>` : ""}</dl>
  ${v ? `<p class="mt-0 mb-3.5 text-[15px]">${d.ch ? `Canal oficial de <b>${esc(d.art)}</b> en YouTube: suena lo último que publicó.` : d.pl ? `Disco completo <b>${esc(d.obra)}</b>, en la lista oficial de YouTube.` : `Suena <b>${esc(d.song || d.obra)}</b>${d.song && d.song !== d.obra ? `, del disco ${esc(d.obra)}` : ""}.`}</p>` : ""}
  <div class="acts">${v ? `<button class="btn" type="button" id="cardPlay">${d.id === nowId ? "Sonando ahora" : d.ch ? "Escuchar su canal" : d.pl ? "Escuchar el disco completo" : "Escuchar aquí"}</button><a class="btn btn-ghost" href="${ytUrl(d)}" target="_blank" rel="noopener">Ver en YouTube</a><button class="btn btn-ghost" type="button" id="cardTrip">Viaje desde aquí</button>` : `<a class="btn" href="https://www.youtube.com/results?search_query=${q}" target="_blank" rel="noopener">Buscar en YouTube</a>`}</div>
  ${d.wd || d.wdx ? `<section class="my-4 border-t border-edge pt-3.5 [&_h3]:mt-0 [&_h3]:mb-2 [&_h3]:text-[17px]" id="det" aria-live="polite" aria-busy="true"><h3>${esc(detTitle(d))}</h3><p class="${TW.detload}">Buscando los datos de ${d.ch || d.wdk === "artista" ? "este artista" : d.pl || d.wdk === "disco" ? "este disco" : "esta canción"}…</p></section>` : ""}
  <details class="more"><summary>¿Conoces un video mejor o el canal oficial?</summary>
  <form class="mt-2.5 flex flex-wrap gap-2 [&_input]:flex-[1_1_220px]" id="lform"><input type="url" id="lurl" placeholder="Pega el enlace de YouTube" aria-label="Enlace del video" required><button class="btn btn-ghost" type="submit">${url ? "Cambiar enlace" : "Aportar enlace"}</button></form></details>
  <p class="msg" id="lmsg" role="status"></p>
  <div class="acts mt-3.5"><button class="btn btn-ghost" type="button" id="cardSounds">Sonidos para crear en este estilo</button></div>
  ${rel.length ? `<div class="${TW.rel}"><p>Relacionadas por escena y lugar</p>${rel.map((x) => relRow(x, x.year || "s/f")).join("")}</div>` : ""}
  ${conn.length ? `<div class="${TW.rel}"><p>Conexiones: ${esc(d.sub && d.sub !== g.n ? d.sub : g.n)} en otros países</p>${conn.map((x) => relRow(x, esc(countryOf(x)), ";font-size:15px")).join("")}</div>` : ""}
  ${d.wd ? `<p class="${TW.src}">Dato de <a href="https://www.wikidata.org/wiki/${d.wd}" target="_blank" rel="noopener">Wikidata</a>, la base abierta de Wikipedia. Lugar: origen del artista.</p>` : ""}
  <p class="${TW.src}"><a href="${repUrl(d)}" target="_blank" rel="noopener">Reportar un problema con esta ficha</a>: derechos, video no oficial o datos equivocados.</p>`;
  $("list").hidden = true;
  $("card").hidden = false;
  $("back").onclick = () => {
    state.open = "";
    stopTour();
    showList();
  };
  $("card")
    .querySelectorAll(".rel .item")
    .forEach((b) => (b.onclick = () => openCard(b.dataset.id)));
  $("cardSounds").onclick = openSounds;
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

/* ficha completa */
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

// opts.openSounds abre el panel de sonidos (src/ui/sounds.js) desde el botón de la ficha
export function initCard(opts) {
  openSounds = opts.openSounds;
}
