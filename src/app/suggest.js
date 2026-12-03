// «Sugerir una ficha»: la persona suma una canción que falta. Queda en este navegador, marcada como
// pendiente, hasta que un curador la revise.
import { CITIES } from "../data/places.js";
import { GEN } from "../data/genres.js";
import { OK_HOSTS, store, esc } from "../lib/util.js";
import { $ } from "./core.js";
import { extra, build } from "./library.js";
import { render } from "./list.js";
import { openCard } from "./card.js";

const fillSubs = () => {
  $("sSub").innerHTML = GEN[+$("sGen").value].s.map((s) => `<option>${esc(s)}</option>`).join("");
};

export const openSuggest = () => {
  $("smsg").textContent = "";
  $("suggest").showModal();
};

export function initSuggest() {
  $("sCity").innerHTML = Object.entries(CITIES)
    .map(([k, c]) => `<option value="${k}">${esc(c[0])}, ${esc(c[1])}</option>`)
    .join("");
  $("sGen").innerHTML = GEN.map((g, i) => `<option value="${i}">${esc(g.n)}</option>`).join("");
  $("sGen").onchange = fillSubs;
  fillSubs();
  $("sform").onsubmit = (e) => {
    e.preventDefault();
    const u = $("sUrl").value.trim();
    let href = "";
    if (u) {
      try {
        const x = new URL(u);
        if (!OK_HOSTS.test(x.hostname)) throw 0;
        href = x.href;
      } catch (z) {
        $("smsg").textContent = "El enlace debe ser de YouTube, Bandcamp, SoundCloud, Audius o Spotify.";
        return;
      }
    }
    const n = {
      id: "u" + Date.now(),
      art: $("sArt").value.trim(),
      obra: $("sObra").value.trim(),
      year: +$("sYear").value,
      city: $("sCity").value,
      gen: +$("sGen").value,
      sub: $("sSub").value,
      esc: "",
      url: href,
    };
    if (!n.art || !n.obra || !n.year) {
      $("smsg").textContent = "Completa artista, obra y año.";
      return;
    }
    extra.push(n);
    store.set("gm2-extra", extra);
    build();
    $("sform").reset();
    fillSubs();
    $("suggest").close();
    render();
    openCard(n.id);
  };
}
