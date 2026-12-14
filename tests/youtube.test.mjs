// Pruebas de las utilidades de la API de YouTube (lib/youtube.mjs) y de la ruta retirada /api/buscar.
import { test } from "node:test";
import assert from "node:assert/strict";
import { isOfficial, normQ, unhtml, ytFailure } from "../lib/youtube.mjs";

let calls = 0;
globalThis.fetch = async (url) => {
  calls++;
  throw new Error("URL inesperada " + url);
};
const { default: worker } = await import("../worker/index.mjs");
const env = { ASSETS: { fetch: async () => new Response("archivo") }, YOUTUBE_API_KEY: "clave" };
const ctx = { waitUntil: () => {} };

test("normaliza la búsqueda", () => {
  assert.equal(normQ("  Bad   «Bunny» "), "bad bunny");
  assert.equal(normQ("x".repeat(300)).length, 100);
  assert.equal(normQ(null), "");
});

test("limpia títulos y reconoce videos oficiales", () => {
  assert.equal(unhtml("Rock &amp; Roll &#39;69"), "Rock & Roll '69");
  assert.equal(isOfficial({ channelTitle: "Artista - Topic" }), true);
  assert.equal(isOfficial({ channelTitle: "ArtistaVEVO" }), true);
  assert.equal(isOfficial({ channelTitle: "Un fan", description: "Provided to YouTube by Sello" }), true);
  assert.equal(isOfficial({ channelTitle: "Un fan", description: "" }), false);
});

test("/api/buscar está retirada: pide recargar, no llama a YouTube ni se guarda", async () => {
  const r = await worker.fetch(new Request("https://globmusic.test/api/buscar?q=hola"), env, ctx);
  assert.equal(r.status, 410);
  assert.equal(r.headers.get("cache-control"), "no-store");
  assert.match((await r.json()).error, /recarga la página/);
  assert.equal(calls, 0);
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
