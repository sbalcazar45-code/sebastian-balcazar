// Pruebas de navegador (punto M3 del backlog): la app construida (dist/, con la biblioteca mundial)
// servida por `vite preview`, en Chromium. La API (/api/*) y YouTube se simulan en cada prueba
// (e2e/helpers.mjs): las pruebas no dependen de claves, de Supabase ni de la red.
// Correr: npm run build:prod (o npm run build con public/data ya descargada) y luego npm run e2e.
import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "e2e",
  timeout: 60_000,
  expect: { timeout: 15_000 },
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["list"], ["github"]] : "list",
  use: {
    baseURL: "http://127.0.0.1:4173",
    trace: "off",
    locale: "es-CL",
    // el service worker (public/sw.js) haría que algunas peticiones no pasen por page.route:
    // se bloquea en todas las pruebas menos la de modo sin conexión, que lo activa
    serviceWorkers: "block",
  },
  projects: [
    { name: "escritorio", use: { ...devices["Desktop Chrome"] } },
    { name: "celular", use: { ...devices["Pixel 7"] }, grep: /@celular/ },
  ],
  webServer: {
    command: "npx vite preview --host 127.0.0.1 --port 4173 --strictPort",
    url: "http://127.0.0.1:4173",
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
  },
});
