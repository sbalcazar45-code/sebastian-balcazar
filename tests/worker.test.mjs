// Pruebas del punto de entrada en Cloudflare Workers (worker/index.mjs) con el entorno simulado.
import { test } from "node:test";
import assert from "node:assert/strict";

// caché de Cloudflare simulada
const store = new Map();
globalThis.caches = {
  default: {
    match: async (req) => store.get(req.url)?.clone(),
    put: async (req, res) => void store.set(req.url, res),
  },
};
let wikidataCalls = 0;
const agents = [];
globalThis.fetch = async (url, init = {}) => {
  const u = String(url);
  if (u.startsWith("https://query.wikidata.org/")) {
    wikidataCalls++;
    agents.push(init.headers?.["user-agent"]);
    // Q999 simula una caída de Wikidata
    if (decodeURIComponent(String(init.body)).includes("wd:Q999")) return new Response("caída", { status: 503 });
    return Response.json({ results: { bindings: [] } });
  }
  throw new Error("URL inesperada " + u);
};
const { default: worker } = await import("../worker/index.mjs");

const assets = [];
const env = {
  ASSETS: { fetch: async (req) => (assets.push(new URL(req.url).pathname), new Response("archivo")) },
  GM_BILLING_ENABLED: "",
  SUPABASE_URL: "https://sb.test/rest/v1/",
};
const waits = [];
const ctx = { waitUntil: (p) => waits.push(p) };
const call = (path, init) => worker.fetch(new Request("https://globmusic.test" + path, init), env, ctx);

test("fuera de /api sirve los archivos", async () => {
  const r = await call("/privacidad.html");
  assert.equal(await r.text(), "archivo");
  assert.deepEqual(assets, ["/privacidad.html"]);
});

test("rutas de la API: existentes, inexistentes y métodos no permitidos", async () => {
  const c = await call("/api/config");
  assert.equal(c.status, 200);
  assert.equal((await c.json()).billing, false);
  // la configuración llega a las funciones por process.env, como en Vercel
  assert.equal(process.env.SUPABASE_URL, "https://sb.test/rest/v1/");
  assert.equal((await call("/api/nada")).status, 404);
  assert.equal((await call("/api/__proto__")).status, 404);
  const m = await call("/api/config", { method: "POST" });
  assert.equal(m.status, 405);
  assert.equal(m.headers.get("allow"), "GET, HEAD");
});

test("las respuestas de la API llevan cabeceras de seguridad", async () => {
  const r = await call("/api/config");
  assert.equal(r.headers.get("x-content-type-options"), "nosniff");
  assert.match(r.headers.get("strict-transport-security"), /max-age=/);
});

test("la ficha completa se guarda en la caché y no vuelve a consultar Wikidata", async () => {
  const a = await call("/api/ficha?id=Q187745");
  assert.equal(a.status, 200);
  await Promise.all(waits);
  const b = await call("/api/ficha?id=Q187745");
  assert.equal(b.status, 200);
  assert.equal(wikidataCalls, 1);
  assert.equal((await call("/api/ficha?id=malo")).status, 400);
});

test("HEAD responde como GET pero sin cuerpo", async () => {
  const r = await call("/api/config", { method: "HEAD" });
  assert.equal(r.status, 200);
  assert.match(r.headers.get("content-type"), /json/);
  assert.equal(r.headers.get("x-content-type-options"), "nosniff");
  assert.equal(await r.text(), "");
  assert.equal((await call("/api/waitlist", { method: "HEAD" })).status, 405);
});

test("un fallo de Wikidata se guarda en la caché y no se reintenta en cada visita", async () => {
  const before = wikidataCalls;
  const a = await call("/api/ficha?id=Q999");
  assert.equal(a.status, 502);
  await Promise.all(waits);
  const b = await call("/api/ficha?id=Q999");
  assert.equal(b.status, 502);
  assert.equal(wikidataCalls - before, 1);
});

test("el User-Agent ante Wikidata no apunta a Vercel", () => {
  assert.ok(agents.length > 0);
  for (const ua of agents) {
    assert.doesNotMatch(ua, /vercel\.app/);
    assert.match(ua, /^GLOBMUSIC\/[\d.]+ \(https:\/\/\S+\) ficha$/);
  }
});
