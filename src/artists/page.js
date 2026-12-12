// Página pública de un artista (artista.html?a=dirección): sus datos, botones a todas sus
// plataformas, sus canciones y un enlace para escucharlo en el globo. Sale de /api/artistas.
import { GEN } from "../data/genres.js";
import { PLATFORMS, okArtist, upcoming } from "../lib/artists.js";
import { gmapsUrl } from "../lib/maps.js";
import { esc } from "../lib/util.js";

const $ = (id) => document.getElementById(id);
const slug = new URLSearchParams(location.search).get("a") || "";
const MONTHS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sept", "oct", "nov", "dic"];
const day = (s) => {
  const [y, m, d] = s.split("-").map(Number);
  return `${d} ${MONTHS[m - 1]} ${y}`;
};
const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const evHTML = (e) =>
  `<div class="card"><p class="m-0 dim">${esc(day(e.date))}${e.until ? " al " + esc(day(e.until)) : ""}${e.time ? " · " + esc(e.time) + " h" : ""}</p><h3 class="mt-1 mb-1">${esc(e.title)}</h3><p class="m-0">${esc(e.venue)}, ${esc(e.city)}${e.country ? ", " + esc(e.country) : ""}${e.price ? ` · <b>${esc(e.price)}</b>` : ""}</p>${e.info ? `<p class="mt-1 mb-0 dim">${esc(e.info)}</p>` : ""}<p class="row mt-3 mb-0">${e.tickets ? `<a class="plat" href="${esc(e.tickets)}" target="_blank" rel="noopener noreferrer">Comprar entradas</a>` : ""}<a class="plat" href="${esc(gmapsUrl({ q: [e.venue, e.city, e.country].filter(Boolean).join(", ") }))}" target="_blank" rel="noopener noreferrer">Cómo llegar</a></p></div>`;

function show(a) {
  document.title = `${a.n}, ${a.c} · GLOBMUSIC`;
  $("name").textContent = a.n;
  $("where").textContent = `${a.c}, ${a.p}`;
  $("style").textContent = [GEN[a.g]?.n, a.sub].filter(Boolean).join(" · ");
  $("bio").textContent = a.bio;
  $("bio").hidden = !a.bio;
  $("onGlobe").href = "/?artista=" + encodeURIComponent(a.s);
  $("plats").innerHTML =
    PLATFORMS.filter((p) => a.l[p.k])
      .map((p) => `<a class="plat" href="${esc(a.l[p.k])}" target="_blank" rel="noopener noreferrer">${esc(p.n)}</a>`)
      .join("") || `<span class="dim">Sin enlaces todavía.</span>`;
  $("tracks").innerHTML = a.t
    .map(
      (t) =>
        `<li><b>${esc(t.t)}</b>${t.yr ? `<span class="dim">${t.yr}</span>` : ""}<a href="https://www.youtube.com/watch?v=${esc(t.y)}" target="_blank" rel="noopener noreferrer">Ver en YouTube</a></li>`,
    )
    .join("");
  const evs = upcoming(a.e, today());
  $("evBox").hidden = !evs.length;
  $("events").innerHTML = evs.map(evHTML).join("");
  $("relBox").hidden = !a.r.length;
  $("rels").innerHTML = a.r
    .map(
      (r) =>
        `<li><b>${esc(r.title)}</b><span class="dim">${esc(day(r.date))}</span><a href="${esc(r.url)}" target="_blank" rel="noopener noreferrer">Escuchar</a></li>`,
    )
    .join("");
  $("msg").hidden = true;
  $("art").hidden = false;
}

$("share").onclick = async () => {
  const data = { title: document.title, url: location.href };
  try {
    if (navigator.share) await navigator.share(data);
    else {
      await navigator.clipboard.writeText(location.href);
      $("share").textContent = "Enlace copiado";
    }
  } catch {}
};

fetch("/api/artistas")
  .then((r) => (r.ok ? r.json() : Promise.reject()))
  .then((j) => {
    const a = (j.artists || []).find((x) => x.s === slug);
    if (a && okArtist(a)) show(a);
    else $("msg").textContent = "No encontramos a este artista. Puede que todavía esté en revisión.";
  })
  .catch(() => ($("msg").textContent = "No pudimos cargar al artista. Intenta de nuevo en unos minutos."));
