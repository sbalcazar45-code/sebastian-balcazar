// GLOBMUSIC: punto de entrada. Conecta las partes de la app (src/app/) y la arranca.
//
//   core.js     estado de los filtros y ayudas que usan todos
//   library.js  fichas: curadas, sugeridas y biblioteca mundial (descarga por género)
//   filters.js  país, años, orden y subgéneros
//   list.js     lista de resultados y render()
//   globe.js    globo, pines, rutas y conexiones (el cielo en src/globe/sky.js)
//   player.js   reproductor de YouTube, cola y viaje por el mundo
//   card.js     ficha y ficha completa (/api/ficha)
//   modes.js    viaje guiado y «Recorrer décadas»
//   search.js   buscador y sugerencias
//   suggest.js  «Sugerir una ficha»
//   start.js    pantalla de inicio y género en la URL
//   markup.js   clases de Tailwind y piezas de HTML compartidas
//
// Los módulos se importan entre sí (por ejemplo, la lista dibuja el globo y el globo vuelve a
// filtrar la lista): por eso ninguno hace nada al importarse. Cada uno exporta init…(), y aquí
// se llaman en orden cuando ya están todos cargados.
import { $, state } from "./app/core.js";
import { DATA, LOADED, ensureGenre, drawStats, refreshIndexes, loadIndex, loadBlocklist } from "./app/library.js";
import { initFilters } from "./app/filters.js";
import { render, initList } from "./app/list.js";
import { initGlobe, sunTick } from "./app/globe.js";
import { playQueue, initPlayer } from "./app/player.js";
import { initCard } from "./app/card.js";
import { stopAll, initModes } from "./app/modes.js";
import { initSearch } from "./app/search.js";
import { initSuggest } from "./app/suggest.js";
import { initStart, openStart, fromUrl } from "./app/start.js";
import { PLAY } from "./app/markup.js";
import { setupSounds } from "./ui/sounds.js";
import { setupMember } from "./ui/member.js";
import { setupTheme } from "./ui/theme.js";

initFilters();
initSuggest();
drawStats();
initGlobe();
initPlayer();
initList();
initModes();

/* panel de sonidos (src/ui/sounds.js) */
const openSounds = setupSounds({
  $,
  state,
  getData: () => DATA,
  loaded: LOADED,
  ensureGenre,
  stopAll,
  playQueue,
  playIcon: PLAY,
});
initCard({ openSounds });

document.querySelectorAll("[data-close]").forEach((b) => (b.onclick = () => b.closest("dialog").close()));
$("sample").firstChild.textContent =
  `Toda la música suena dentro de la app con el reproductor oficial de YouTube: canciones, discos completos y canales oficiales de artistas. La música se queda en YouTube; GLOBMUSIC la ordena por lugar, época y estilo y la conecta entre países. No alojamos, no descargamos ni vendemos música.`;
initSearch();

/* GLOBMUSIC Plus y lista de espera (src/ui/member.js) */
setupMember($);
setupTheme($("themeBtn"));

loadIndex();
initStart();
({ g: state.gen, s: state.sub } = fromUrl());
refreshIndexes();
sunTick();
render();
if (state.gen < 0) openStart();
loadBlocklist();
