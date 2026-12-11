// Pruebas de la búsqueda en YouTube (lib/youtube.mjs y /api/buscar en el worker) con YouTube simulado.
import { test } from "node:test";
import assert from "node:assert/strict";
import { normQ, parseSearch, searchUrl, ytFailure } from "../lib/youtube.mjs";

const store = new Map();
globalThis.caches = {
  default: {
    match: async (req) => store.get(req.url)?.clone(),
    put: async (req, res) => void store.set(req.url, res),
  },
};
const item = (id, title, channelTitle, description = "", extra = {}) => ({
  id: { kind: "youtube#video", videoId: id },
  snippet: {
    title,
    channelTitle,
    description,
    publishedAt: "2024-05-01T00:00:00Z",
    liveBroadcastContent: "none",
    ...extra,
  },
});
let calls = [],
  status = 200,
  errBody = {};
globalThis.fetch = async (url) => {
  const u = new URL(String(url));
  if (u.origin !== "https://www.googleapis.com") throw new Error("URL inesperada " + u);
  calls.push(u);
  if (status !== 200) return Response.json(errBody, { status });
  return Response.json({
    items: [
      item("aaaaaaaaaaa", "Fan cover", "Un fan"),
      item("bbbbbbbbbbb", "Rock &amp; Roll", "Artista - Topic", "Provided to YouTube by Sello"),
      item("ccccccccccc", "En vivo ahora", "Radio", "", { liveBroadcastContent: "live" }),
      { id: { kind: "youtube#video", videoId: "corto" }, snippet: { title: "x" } },
    ],
  });
};
const { default: worker } = await import("../worker/index.mjs");
const env = { ASSETS: { fetch: async () => new Response("archivo") } };
const waits = [];
const ctx = { waitUntil: (p) => waits.push(p) };
const call = async (path) => {
  const r = await worker.fetch(new Request("https://globmusic.test" + path), env, ctx);
  await Promise.all(waits.splice(0));
  return r;
};

test("normaliza la búsqueda", () => {
  assert.equal(normQ("  Bad   «Bunny» "), "bad bunny");
  assert.equal(normQ("x".repeat(300)).length, 100);
  assert.equal(normQ(null), "");
});

test("lee los resultados: oficiales primero, sin transmisiones en vivo ni ids raros", () => {
  const out = parseSearch({
    items: [
      item("aaaaaaaaaaa", "Fan cover", "Un fan"),
      item("bbbbbbbbbbb", "Rock &amp; Roll", "Artista - Topic"),
      item("ddddddddddd", "Video", "ArtistaVEVO"),
      item("ccccccccccc", "En vivo", "Radio", "", { liveBroadcastContent: "live" }),
    ],
  });
  assert.deepEqual(
    out.map((x) => [x.yt, x.t, x.ch, x.of]),
    [
      ["bbbbbbbbbbb", "Rock & Roll", "Artista", true],
      ["ddddddddddd", "Video", "ArtistaVEVO", true],
      ["aaaaaaaaaaa", "Fan cover", "Un fan", false],
    ],
  );
  assert.equal(out[0].y, 2024);
  assert.deepEqual(parseSearch(null), []);
});

test("la consulta pide solo música que se pueda ver dentro de la app", () => {
  const u = new URL(searchUrl("bad bunny", "k"));
  assert.equal(u.searchParams.get("videoCategoryId"), "10");
  assert.equal(u.searchParams.get("videoEmbeddable"), "true");
  assert.equal(u.searchParams.get("type"), "video");
});

test("sin clave responde que no está activa y no llama a YouTube", async () => {
  delete process.env.YOUTUBE_API_KEY;
  const r = await call("/api/buscar?q=hola");
  assert.equal(r.status, 503);
  assert.equal(calls.length, 0);
});

test("busca, guarda en la caché y reutiliza la misma búsqueda escrita distinto", async () => {
  env.YOUTUBE_API_KEY = "clave";
  const r = await call("/api/buscar?q=Bad%20Bunny");
  assert.equal(r.status, 200);
  const b = await r.json();
  assert.equal(b.q, "bad bunny");
  assert.deepEqual(
    b.items.map((x) => x.yt),
    ["bbbbbbbbbbb", "aaaaaaaaaaa"],
  );
  assert.equal(calls.length, 1);
  assert.equal(calls[0].searchParams.get("q"), "bad bunny");
  const again = await call("/api/buscar?q=%20bad%20%20BUNNY%20");
  assert.equal(again.status, 200);
  assert.equal(calls.length, 1);
});

test("rechaza búsquedas vacías sin llamar a YouTube", async () => {
  const r = await call("/api/buscar?q=%20a%20");
  assert.equal(r.status, 400);
  assert.equal(calls.length, 1);
});

// cuerpo de error como lo manda Google: reason en errors[] y en details[] (ErrorInfo)
const gErr = (code, reason, info) => ({
  error: {
    code,
    errors: [{ reason }],
    details: info ? [{ "@type": "type.googleapis.com/google.rpc.ErrorInfo", reason: info }] : [],
  },
});

test("distingue por qué YouTube rechaza la búsqueda", () => {
  const cases = [
    [403, gErr(403, "quotaExceeded"), 503, /agotaron/],
    [400, gErr(400, "badRequest", "API_KEY_INVALID"), 503, /clave no es válida/],
    [403, gErr(403, "accessNotConfigured", "SERVICE_DISABLED"), 503, /no está habilitada/],
    [403, gErr(403, "forbidden", "API_KEY_HTTP_REFERRER_BLOCKED"), 503, /no tiene permiso/],
    [403, gErr(403, "forbidden", "API_KEY_SERVICE_BLOCKED"), 503, /no tiene permiso/],
    [500, gErr(500, "backendError"), 502, /no respondió/],
    [503, null, 502, /no respondió/],
  ];
  for (const [http, body, st, msg] of cases) {
    const f = ytFailure(http, body);
    assert.equal(f.status, st, JSON.stringify(body));
    assert.match(f.error, msg);
  }
  assert.match(ytFailure(403, gErr(403, "quotaExceeded")).cache, /600/);
  assert.match(ytFailure(400, gErr(400, "badRequest", "API_KEY_INVALID")).cache, /=60$/);
});

test("cupo agotado, clave inválida y caídas de YouTube en /api/buscar", async () => {
  status = 403;
  errBody = gErr(403, "quotaExceeded");
  const r = await call("/api/buscar?q=otra");
  assert.equal(r.status, 503);
  assert.match((await r.json()).error, /agotaron/);
  status = 400;
  errBody = gErr(400, "badRequest", "API_KEY_INVALID");
  const k = await call("/api/buscar?q=cuarta");
  assert.equal(k.status, 503);
  assert.match((await k.json()).error, /clave no es válida/);
  status = 500;
  errBody = {};
  const e = await call("/api/buscar?q=tercera");
  assert.equal(e.status, 502);
  status = 200;
});
