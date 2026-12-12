// Panel «Novedades»: lee public/novedades.json (lo actualiza cada semana un agente, con revisión en un
// pull request) y lo muestra por tipo. Un punto en el botón avisa si hay novedades desde la última visita.
import { esc, store } from "../lib/util.js";
import { newsList, validateNews } from "../lib/news.js";
import { gmapsUrl } from "../lib/maps.js";

const TABS = [
  ["", "Todo"],
  ["lanzamiento", "Lanzamientos"],
  ["noticia", "Noticias"],
  ["evento", "Eventos"],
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
export function setupNews($, { search }) {
  let data = null,
    tab = "";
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
    const list = newsList(data, today(), tab);
    $("newsList").innerHTML = list.length
      ? `<ol class="m-0 list-none divide-y divide-edge p-0">${list
          .map((x) => {
            const when =
              x.tipo === "evento" && x.hasta && x.hasta !== x.fecha
                ? `${day(x.fecha)} al ${day(x.hasta)}`
                : day(x.fecha);
            const meta = [x.artista, x.lugar].filter(Boolean).map(esc).join(" · ");
            return `<li class="py-3.5 first:pt-0"><p class="m-0 mb-1 font-mono text-[12px] tracking-wide text-dim uppercase"><span class="text-neon-ink">${LABEL[x.tipo]}</span> · ${esc(when)}</p><b class="block text-[17px] leading-snug">${esc(x.titulo)}</b>${meta ? `<p class="m-0 mt-0.5 text-[13.5px] text-dim">${meta}</p>` : ""}<p class="mt-1.5 mb-2 text-[15px]">${esc(x.texto)}</p><p class="m-0 flex flex-wrap gap-x-4 gap-y-1 text-sm"><a class="font-bold text-neon-ink" href="${esc(x.url)}" target="_blank" rel="noopener noreferrer">Leer en ${esc(x.fuente)}</a>${x.artista ? `<button class="linkbtn" type="button" data-art="${esc(x.artista)}">Buscar ${esc(x.artista)} en el mapa</button>` : ""}${x.tipo === "evento" && x.lugar ? `<a class="font-semibold text-ink" href="${esc(gmapsUrl({ q: x.lugar }))}" target="_blank" rel="noopener noreferrer">Ver el lugar en Google Maps</a>` : ""}</p></li>`;
          })
          .join("")}</ol>`
      : `<p class="m-0 text-[15px] text-dim">${data && data.actualizado ? "No hay novedades de este tipo esta semana." : "Las novedades se publican cada semana. Vuelve pronto."}</p>`;
    $("newsFoot").textContent =
      (data && data.actualizado ? `Actualizado el ${day(data.actualizado)}. ` : "") +
      "Resúmenes propios de cada noticia, revisados antes de publicarse; la información completa está en cada fuente. Las fechas de eventos pueden cambiar: confírmalas en la fuente.";
  };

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
    const b = e.target.closest("[data-art]");
    if (!b) return;
    $("news").close();
    search(b.dataset.art);
  });
}
