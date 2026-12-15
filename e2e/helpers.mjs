// Ayudas de las pruebas de navegador: API y YouTube simulados, y errores de la página.

// Respuestas por defecto de la API; cada prueba puede cambiar `musica`.
export async function mockApi(page, { musica } = {}) {
  const calls = { musica: 0 };
  await page.route("**/api/**", (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === "/api/musica") {
      calls.musica++;
      if (musica) return musica(route, url);
      return route.fulfill({ json: { items: [] } });
    }
    if (url.pathname === "/api/config") return route.fulfill({ json: { billing: false } });
    if (url.pathname === "/api/artistas") return route.fulfill({ json: { artists: [] } });
    return route.fulfill({ json: {} });
  });
  // nada de YouTube ni de teselas externas: las pruebas no salen a internet
  await page.route(/youtube\.com|ytimg\.com|youtube-nocookie\.com|openfreemap\.org/, (r) => r.abort());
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
