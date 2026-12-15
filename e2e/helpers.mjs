// Ayudas de las pruebas de navegador: API y YouTube simulados, y errores de la página.

const FAKE_YT = `window.__yt = { opts: null, loads: [], plays: 0 };
window.YT = { PlayerState: { ENDED: 0, PLAYING: 1, PAUSED: 2, CUED: 5 }, Player: class {
  constructor(el, o) { window.__yt.opts = o; setTimeout(() => o.events && o.events.onReady && o.events.onReady({ target: this }), 10); }
  loadVideoById(x) { window.__yt.loads.push(x); } cueVideoById() {} playVideo() { window.__yt.plays++; } pauseVideo() {} stopVideo() {}
  getPlayerState() { return 1; } getPlaylistIndex() { return 0; } getCurrentTime() { return 0; } getDuration() { return 200; }
  setVolume() {} mute() {} unMute() {} isMuted() { return false; } destroy() {} } };
window.onYouTubeIframeAPIReady && window.onYouTubeIframeAPIReady();`;

// Respuestas por defecto de la API; cada prueba puede cambiar `musica`.
export async function mockApi(page, { musica, artistas = [] } = {}) {
  const calls = { musica: 0 };
  await page.route("**/api/**", (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === "/api/musica") {
      calls.musica++;
      if (musica) return musica(route, url);
      return route.fulfill({ json: { items: [] } });
    }
    if (url.pathname === "/api/config") return route.fulfill({ json: { billing: false } });
    if (url.pathname === "/api/artistas") return route.fulfill({ json: { artists: artistas } });
    return route.fulfill({ json: {} });
  });
  // nada de YouTube ni de teselas externas: las pruebas no salen a internet. El reproductor de
  // YouTube se reemplaza por uno falso que anota qué se le pidió (window.__yt).
  await page.route(/youtube\.com|ytimg\.com|youtube-nocookie\.com|openfreemap\.org/, (r) =>
    r.request().url().startsWith("https://www.youtube.com/iframe_api")
      ? r.fulfill({ contentType: "text/javascript", body: FAKE_YT })
      : r.abort(),
  );
  return calls;
}

// Errores de JavaScript de la página: cada prueba termina sin ninguno
export function pageErrors(page) {
  const errs = [];
  page.on("pageerror", (e) => errs.push(e.message));
  return errs;
}

// Abre la app con un género ya elegido (sin el diálogo de inicio)
export async function openGenre(page, slug = "rock", extra = "") {
  await page.goto(`/?g=${slug}${extra}`);
  await page.locator("#list button[data-id]").first().waitFor();
}
