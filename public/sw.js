// GLOBMUSIC sin conexión: guarda la app y el último género para volver a abrirlos sin internet.
// Lo registra src/app/offline.js. Sin dependencias: lo que hace está todo aquí.
//
// - Páginas (index.html, artistas.html…): primero la red; sin conexión, la última copia guardada.
// - /assets/*: archivos con hash en el nombre (no cambian nunca): primero la copia guardada.
// - /data/*: primero la red y, sin conexión, la copia guardada. Del catálogo por género se guarda
//   solo el último género abierto (cada uno pesa varios MB); index.json y artists.json se guardan.
// - /api/*, YouTube, teselas del mapa y todo lo de otros dominios: no se tocan (pasan directo).
//   La música suena desde YouTube y sin conexión no puede sonar: la app lo avisa.
const VERSION = "v1";
const SHELL = "gm-shell-" + VERSION,
  DATA = "gm-data-" + VERSION;

// las páginas y lo que cargan (scripts, estilos, fuentes): se leen del HTML al instalar
async function precache() {
  const c = await caches.open(SHELL);
  const urls = new Set(["/"]);
  try {
    const html = await (await fetch("/", { cache: "no-cache" })).text();
    for (const m of html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)) urls.add(m[1]);
    for (const u of ["/theme.js"]) if (html.includes(u)) urls.add(u);
  } catch {
    return;
  }
  await Promise.all([...urls].map((u) => c.add(u).catch(() => {})));
}

self.addEventListener("install", (e) => {
  e.waitUntil(precache().then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((ks) =>
        Promise.all(ks.filter((k) => k.startsWith("gm-") && k !== SHELL && k !== DATA).map((k) => caches.delete(k))),
      )
      .then(() => self.clients.claim()),
  );
});

// número de género de data/g/<n>.json o data/g/<n>-<i>.json
const genreOf = (path) => (path.match(/^\/data\/g\/(\d+)(?:-\d+)?\.json$/) || [])[1];

async function putData(req, res) {
  const c = await caches.open(DATA);
  const g = genreOf(new URL(req.url).pathname);
  if (g !== undefined)
    for (const k of await c.keys()) {
      const o = genreOf(new URL(k.url).pathname);
      if (o !== undefined && o !== g) await c.delete(k);
    }
  await c.put(req, res);
}

async function networkFirst(req, cacheName, store) {
  try {
    const res = await fetch(req);
    if (res.ok) {
      const copy = res.clone();
      if (store) await store(req, copy);
      else await (await caches.open(cacheName)).put(req, copy);
    }
    return res;
  } catch (err) {
    const hit = await caches.match(req, { ignoreSearch: req.mode === "navigate", ignoreVary: true });
    if (hit) return hit;
    // una página que nunca se guardó: la app principal, si está
    if (req.mode === "navigate") {
      const app = await caches.match("/", { ignoreVary: true });
      if (app) return app;
    }
    throw err;
  }
}

async function cacheFirst(req) {
  // ignoreVary: el servidor puede responder con «Vary: Origin» y los módulos se piden con Origin
  const hit = await caches.match(req, { ignoreVary: true });
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok) await (await caches.open(SHELL)).put(req, res.clone());
  return res;
}

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin || url.pathname.startsWith("/api/")) return;
  if (req.mode === "navigate") e.respondWith(networkFirst(req, SHELL));
  else if (url.pathname.startsWith("/assets/")) e.respondWith(cacheFirst(req));
  else if (url.pathname.startsWith("/data/")) e.respondWith(networkFirst(req, DATA, putData));
  else if (/^\/(theme\.js|novedades\.json|blocklist\.json|countries-50m\.json)$/.test(url.pathname))
    e.respondWith(networkFirst(req, SHELL));
});

// La página manda lo que ya cargó antes de que este service worker la controlara (la primera
// visita): se guarda igual, casi siempre desde la caché del navegador.
self.addEventListener("message", (e) => {
  const urls = e.data && e.data.type === "warm" && Array.isArray(e.data.urls) ? e.data.urls : [];
  e.waitUntil(
    Promise.all(
      urls.slice(0, 200).map(async (u) => {
        const url = new URL(u, self.location.origin);
        if (url.origin !== self.location.origin) return;
        const req = new Request(url.pathname);
        if (url.pathname.startsWith("/assets/")) return cacheFirst(req).catch(() => {});
        if (url.pathname.startsWith("/data/"))
          return fetch(req)
            .then((res) => res.ok && putData(req, res))
            .catch(() => {});
      }),
    ),
  );
});
