// Flujos principales de GLOBMUSIC en el navegador (ver playwright.config.mjs).
import { test, expect } from "@playwright/test";
import { mockApi, pageErrors, openGenre } from "./helpers.mjs";

test("primera visita: hay que elegir un género, y al elegirlo aparecen temas y su lustro", async ({ page }) => {
  const errs = pageErrors(page);
  await mockApi(page);
  await page.goto("/");
  const start = page.locator("#start");
  await expect(start).toBeVisible();
  // sin género no se puede cerrar
  await page.keyboard.press("Escape");
  await expect(start).toBeVisible();
  await page.locator("#startGrid [data-g]").filter({ hasText: "Rock" }).first().click();
  await expect(start).toBeHidden();
  await expect(page.locator("#list button[data-id]").first()).toBeVisible();
  await expect(page.locator("#yrOut")).toHaveText(/\d{4}.\d{4}/);
  expect(page.url()).toContain("g=rock");
  expect(errs).toEqual([]);
});

test("lustros: anterior y siguiente cambian la época y la URL; ?l= abre un lustro", async ({ page }) => {
  const errs = pageErrors(page);
  await mockApi(page);
  await openGenre(page, "rock", "&l=1977");
  await expect(page.locator("#yrOut")).toHaveText(/1975.1979/);
  await page.locator("#luNext").click();
  await expect(page.locator("#yrOut")).toHaveText(/1980.1984/);
  await expect(page).toHaveURL(/l=1980/);
  await page.locator("#luPrev").click();
  await expect(page.locator("#yrOut")).toHaveText(/1975.1979/);
  expect(errs).toEqual([]);
});

test("buscador: un artista de la biblioteca abre su ficha, y Escape la cierra", async ({ page }) => {
  const errs = pageErrors(page);
  const calls = await mockApi(page);
  await openGenre(page);
  await page.locator("#q").fill("Soda Stereo");
  await page.locator("#q").press("Enter");
  const card = page.locator("#card");
  await expect(card).toBeVisible();
  await expect(card).toContainText("Soda Stereo");
  await page.keyboard.press("Escape");
  await expect(card).toBeHidden();
  expect(calls.musica).toBe(0); // lo que está en el mapa no gasta cupo de YouTube
  expect(errs).toEqual([]);
});

test("sin YouTube (cupo del día agotado) el buscador ofrece la biblioteca", async ({ page }) => {
  const errs = pageErrors(page);
  const calls = await mockApi(page, {
    musica: (route) =>
      route.fulfill({
        status: 503,
        headers: { "retry-after": "3600" },
        json: { error: "El buscador de YouTube llegó a su límite de hoy.", limit: "budget" },
      }),
  });
  await openGenre(page);
  await page.locator("#q").fill("prisioneros karaoke zzzq");
  await page.locator("#q").press("Enter");
  const learn = page.locator("#learn");
  await expect(learn).toContainText("límite de hoy");
  await expect(learn).toContainText("En la biblioteca del mapa");
  await learn.locator("[data-near]").filter({ hasText: "Los Prisioneros" }).first().click();
  await expect(page.locator("#card")).toContainText("Los Prisioneros");
  // con el límite vigente, otra búsqueda no vuelve a pedir
  await page.locator("#q").fill("otra cosa zzzq");
  await page.locator("#q").press("Enter");
  await expect(learn).toContainText("límite de hoy");
  expect(calls.musica).toBe(1);
  expect(errs).toEqual([]);
});

test("el logo vuelve al inicio: cierra la ficha y quita filtros y búsqueda", async ({ page }) => {
  const errs = pageErrors(page);
  await mockApi(page);
  await openGenre(page);
  await page.locator("#q").fill("Soda Stereo");
  await page.locator("#q").press("Enter");
  await expect(page.locator("#card")).toBeVisible();
  await page.locator("#home").click();
  await expect(page.locator("#card")).toBeHidden();
  await expect(page.locator("#q")).toHaveValue("");
  expect(errs).toEqual([]);
});

test("panel de artistas sin sesión: muestra el ingreso por correo @celular", async ({ page }) => {
  const errs = pageErrors(page);
  await mockApi(page);
  await page.goto("/artistas.html");
  await expect(page.locator("#login")).toBeVisible();
  await expect(page.locator("#panel")).toBeHidden();
  expect(errs).toEqual([]);
});

test("la app funciona en el celular @celular", async ({ page }) => {
  const errs = pageErrors(page);
  await mockApi(page);
  await openGenre(page);
  await expect(page.locator("#yrOut")).toHaveText(/\d{4}.\d{4}/);
  expect(errs).toEqual([]);
});

test("sugerencias: al escribir aparecen artistas y elegir uno abre su ficha", async ({ page }) => {
  const errs = pageErrors(page);
  await mockApi(page);
  await openGenre(page);
  await page.locator("#q").click();
  await page.locator("#q").pressSequentially("soda ste", { delay: 20 });
  const opt = page.locator("#sug .opt").filter({ hasText: "Soda Stereo" }).first();
  await expect(opt).toBeVisible();
  await opt.click();
  await expect(page.locator("#card")).toContainText("Soda Stereo");
  await expect(page.locator("#sug")).toBeHidden();
  expect(errs).toEqual([]);
});

test("reproductor: pide permiso para YouTube la primera vez y después suena el tema elegido", async ({ page }) => {
  const errs = pageErrors(page);
  await mockApi(page);
  await openGenre(page);
  const first = page.locator("#list button[data-id][aria-label]").first();
  await first.click();
  // primera vez: el permiso para cargar YouTube
  const ok = page.locator("#ytok");
  await expect(ok).toBeVisible();
  await page.locator("#ytokYes").click();
  await expect
    .poll(() => page.evaluate(() => globalThis.__yt && globalThis.__yt.opts && globalThis.__yt.opts.videoId))
    .toBeTruthy();
  // otro tema de la lista se carga en el mismo reproductor
  await page.locator("#list button[data-id][aria-label]").nth(1).click();
  await expect.poll(() => page.evaluate(() => globalThis.__yt.loads.length)).toBeGreaterThan(0);
  expect(errs).toEqual([]);
});

test("globo: girar, acercar, alejar y ver las calles sin errores", async ({ page }) => {
  const errs = pageErrors(page);
  await mockApi(page);
  await openGenre(page);
  const box = await page.locator("#cv").boundingBox();
  const cx = box.x + box.width / 2,
    cy = box.y + box.height / 2;
  await page.mouse.move(cx, cy);
  await page.mouse.down();
  await page.mouse.move(cx + 120, cy + 40, { steps: 8 });
  await page.mouse.up();
  await page.mouse.wheel(0, -400);
  await page.locator("#zin").click();
  await page.locator("#zout").click();
  await page.locator("#zst").click();
  await expect(page.locator("#zst")).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("Escape");
  await expect(page.locator("#zst")).toHaveAttribute("aria-pressed", "false");
  expect(errs).toEqual([]);
});

test("recorrer lustros: empieza, cambia la época y Escape lo detiene", async ({ page }) => {
  const errs = pageErrors(page);
  await mockApi(page);
  await openGenre(page);
  const btn = page.locator("#playYears");
  const before = await page.locator("#yrOut").textContent();
  await btn.click();
  await expect(btn).toHaveAttribute("aria-pressed", "true");
  await expect.poll(() => page.locator("#yrOut").textContent()).not.toBe(before);
  await page.keyboard.press("Escape");
  await expect(btn).toHaveAttribute("aria-pressed", "false");
  expect(errs).toEqual([]);
});
