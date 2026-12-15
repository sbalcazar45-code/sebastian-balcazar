// Sugerir un tema: el formulario que suma una canción propia (solo en este navegador).
import { OK_HOSTS, store } from "../lib/util.js";

const $ = (id) => document.getElementById(id);

export function setupSuggest(app) {
  /* sugerir un tema */
  const openSuggest = () => {
    $("smsg").textContent = "";
    $("suggest").showModal();
  };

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
    app.extra.push(n);
    store.set("gm2-extra", app.extra);
    app.build();
    $("sform").reset();
    app.fillSubs();
    $("suggest").close();
    app.render();
    app.openCard(n.id);
  };
  return { openSuggest };
}
