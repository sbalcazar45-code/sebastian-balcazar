// Panel «Novedades»: lee public/novedades.json (lo actualiza cada semana un agente, con revisión en un
// pull request) y lo muestra por tipo. Un punto en el botón avisa si hay novedades desde la última visita.
import { esc, store } from "../lib/util.js";
import { newsList, validateNews } from "../lib/news.js";
import { gmapsUrl } from "../lib/maps.js";
import { artistReleases, artistEvents } from "../lib/artists.js";
import { GEN } from "../data/genres.js";

const TABS = [
  ["", "Todo"],
  ["lanzamiento", "Lanzamientos"],
  ["noticia", "Noticias"],
  ["evento", "Eventos"],
  ["artistas", "Nuevos artistas"],
];
const LABEL = { lanzamiento: "Lanzamiento", noticia: "Noticia", evento: "Evento" };
const MONTHS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sept", "oct", "nov", "dic"];
const day = (s) => {
  const [y, m, d] = s.split("-").map(Number);
  return `${d} ${MONTHS[m - 1]} ${y}`;
};
const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

// $: document.getElementById; search(texto): busca en el mapa (el buscador de la app)
// artists(): artistas de GLOBMUSIC publicados (/api/artistas); goArtist(dirección): lo muestra en el globo
export function setupNews($, { search, artists = () => [], goArtist = () => {} }) {
  let data = null,
    tab = "",
    fCountry = "",
    fGen = "";
  const load = fetch("/novedades.json", { cache: "no-cache" })
    .then((r) => (r.ok ? r.json() : null))
    .then((j) => {
      // un archivo mal formado no se muestra (las pruebas del repositorio ya lo impiden)
      data = j && !validateNews(j).length ? j : null;
      if (data && data.actualizado && data.actualizado !== store.get("gm-news-seen", "")) $("newsDot").hidden = false;
    })
    .catch(() => {});

  const draw = () => {
    $("newsTabs").innerHTML = TABS.map(
      ([k, n]) =>
        `<button class="min-h-9 cursor-pointer rounded-md border border-edge bg-deep px-3 text-sm font-semibold hover:border-neon aria-selected:border-neon aria-selected:bg-raise aria-selected:text-neon-ink" type="button" role="tab" data-tab="${k}" aria-selected="${k === tab}">${n}</button>`,
    ).join("");
    if (tab === "artistas") return drawArtists();
    // los lanzamientos de artistas de GLOBMUSIC se suman a los de la semana
    const mine = [
      ...(!tab || tab === "lanzamiento" ? artistReleases(artists(), today()) : []),
      ...(!tab || tab === "evento" ? artistEvents(artists(), today()) : []),
    ];
    // orden: lanzamientos y noticias del más nuevo al más viejo, luego los eventos (ya ordenados)
    const list = [...mine, ...newsList(data, today(), tab)].sort(
      (a, b) =>
        (a.tipo === "evento") - (b.tipo === "evento") ||
        (a.tipo === "evento" ? a.fecha.localeCompare(b.fecha) : b.fecha.localeCompare(a.fecha)),
    );
    $("newsList").innerHTML = list.length
      ? `<ol class="m-0 list-none divide-y divide-edge p-0">${list
          .map((x) => {
            const when =
              x.tipo === "evento" && x.hasta && x.hasta !== x.fecha
                ? `${day(x.fecha)} al ${day(x.hasta)}`
                : day(x.fecha);
            const meta = [x.artista, x.lugar].filter(Boolean).map(esc).join(" · ");
            return `<li class="py-3.5 first:pt-0"><p class="m-0 mb-1 font-mono text-[12px] tracking-wide text-dim uppercase"><span class="text-neon-ink">${LABEL[x.tipo]}${x.ind ? " · Artista GLOBMUSIC" : ""}</span> · ${esc(when)}</p><b class="block text-[17px] leading-snug">${esc(x.titulo)}</b>${meta ? `<p class="m-0 mt-0.5 text-[13.5px] text-dim">${meta}</p>` : ""}<p class="mt-1.5 mb-2 text-[15px]">${esc(x.texto)}</p><p class="m-0 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">${
              x.ind && x.tipo === "evento"
                ? x.tickets
                  ? `<a class="btn min-h-9!" href="${esc(x.tickets)}" target="_blank" rel="noopener noreferrer">Comprar entradas</a>`
                  : `<a class="font-bold text-neon-ink" href="artista.html?a=${encodeURIComponent(x.ind)}">Ver en su página</a>`
                : `<a class="font-bold text-neon-ink" href="${esc(x.url)}" target="_blank" rel="noopener noreferrer">${x.ind ? "Escuchar el lanzamiento" : `Leer en ${esc(x.fuente)}`}</a>`
            }${x.ind ? `<button class="linkbtn" type="button" data-ind="${esc(x.ind)}">Escuchar en el globo</button>` : x.artista ? `<button class="linkbtn" type="button" data-art="${esc(x.artista)}">Buscar ${esc(x.artista)} en el mapa</button>` : ""}${x.tipo === "evento" && x.lugar ? `<a class="font-semibold text-ink" href="${esc(gmapsUrl({ q: x.lugar }))}" target="_blank" rel="noopener noreferrer">Ver el lugar en Google Maps</a>` : ""}</p></li>`;
          })
          .join("")}</ol>`
      : `<p class="m-0 text-[15px] text-dim">${data && data.actualizado ? "No hay novedades de este tipo esta semana." : "Las novedades se publican cada semana. Vuelve pronto."}</p>`;
    $("newsFoot").textContent =
      (data && data.actualizado ? `Actualizado el ${day(data.actualizado)}. ` : "") +
      "Resúmenes propios de cada noticia, revisados antes de publicarse; la información completa está en cada fuente. Las fechas de eventos pueden cambiar: confírmalas en la fuente.";
  };

  // sección «Nuevos artistas»: los artistas de GLOBMUSIC, por país y estilo
  const drawArtists = () => {
    const all = artists();
    const countries = [...new Set(all.map((a) => a.p))].sort((a, b) => a.localeCompare(b, "es"));
    const gens = [...new Set(all.map((a) => a.g))].sort((a, b) => a - b);
    const list = all.filter((a) => (!fCountry || a.p === fCountry) && (fGen === "" || a.g === +fGen));
    const sel = "min-h-9 rounded-md border border-edge-hi bg-deep px-2 text-sm text-ink";
    $("newsList").innerHTML =
      `<div class="mb-3 flex flex-wrap gap-2"><select class="${sel}" data-f="country" aria-label="País"><option value="">Todos los países</option>${countries.map((c) => `<option${c === fCountry ? " selected" : ""}>${esc(c)}</option>`).join("")}</select><select class="${sel}" data-f="gen" aria-label="Género"><option value="">Todos los géneros</option>${gens.map((g) => `<option value="${g}"${String(g) === fGen ? " selected" : ""}>${esc(GEN[g]?.n || "")}</option>`).join("")}</select></div>${
        list.length
          ? `<ul class="m-0 list-none divide-y divide-edge p-0">${list
              .map(
                (a) =>
                  `<li class="flex flex-wrap items-center gap-x-4 gap-y-1.5 py-3"><div class="min-w-0 flex-1"><b class="block text-[17px]">${esc(a.n)}</b><p class="m-0 text-[13.5px] text-dim">${esc(a.c)}, ${esc(a.p)} · ${esc(GEN[a.g]?.n || "")}${a.sub ? " · " + esc(a.sub) : ""}</p></div><button class="btn min-h-10!" type="button" data-ind="${esc(a.s)}">Escuchar</button><a class="font-semibold text-neon-ink" href="artista.html?a=${encodeURIComponent(a.s)}">Su página</a></li>`,
              )
              .join("")}</ul>`
          : `<p class="m-0 text-[15px] text-dim">${all.length ? "No hay artistas con ese filtro." : "Muy pronto: aquí aparecerán los artistas que se suman a GLOBMUSIC."}</p>`
      }`;
    $("newsFoot").innerHTML =
      'Artistas independientes con membresía de GLOBMUSIC, revisados antes de publicarse. ¿Haces música? <a class="text-neon-ink" href="artistas.html">Pon tu música en el mapa</a>.';
  };
  $("newsList").addEventListener("change", (e) => {
    const f = e.target.closest("[data-f]");
    if (!f) return;
    if (f.dataset.f === "country") fCountry = f.value;
    else fGen = f.value;
    drawArtists();
  });

  $("openNews").onclick = () => {
    load.then(() => {
      if (data && data.actualizado) store.set("gm-news-seen", data.actualizado);
      $("newsDot").hidden = true;
      draw();
      if (!$("news").open) $("news").showModal();
    });
  };
  $("newsTabs").addEventListener("click", (e) => {
    const b = e.target.closest("[data-tab]");
    if (!b) return;
    tab = b.dataset.tab;
    draw();
  });
  $("newsList").addEventListener("click", (e) => {
    const ind = e.target.closest("[data-ind]");
    if (ind) {
      $("news").close();
      goArtist(ind.dataset.ind);
      return;
    }
    const b = e.target.closest("[data-art]");
    if (!b) return;
    $("news").close();
    search(b.dataset.art);
  });
}
