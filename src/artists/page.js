// Página pública de un artista (artista.html?a=dirección): sus datos, botones a todas sus
// plataformas, sus canciones y un enlace para escucharlo en el globo. Sale de /api/artistas.
import { GEN } from "../data/genres.js";
import { PLATFORMS, okArtist } from "../lib/artists.js";
import { esc } from "../lib/util.js";

const $ = (id) => document.getElementById(id);
const slug = new URLSearchParams(location.search).get("a") || "";
const MONTHS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sept", "oct", "nov", "dic"];
const day = (s) => {
  const [y, m, d] = s.split("-").map(Number);
  return `${d} ${MONTHS[m - 1]} ${y}`;
};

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
