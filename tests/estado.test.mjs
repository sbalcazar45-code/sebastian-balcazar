// /api/estado: dice sí o no a cada paso de la activación del panel de artistas, sin datos.
import { test } from "node:test";
import assert from "node:assert/strict";
import { GET } from "../lib/estado.mjs";

const KEYS = [
  "SUPABASE_URL",
  "SUPABASE_PUBLISHABLE_KEY",
  "SUPABASE_SECRET_KEY",
  "GM_ADMIN_EMAILS",
  "YOUTUBE_API_KEY",
  "GM_BILLING_ENABLED",
];
const realFetch = globalThis.fetch;
function setEnv(v) {
  for (const k of KEYS) delete process.env[k];
  Object.assign(process.env, v);
}
const read = async () => {
  const r = await GET();
  assert.equal(r.status, 200);
  assert.equal(r.headers.get("cache-control"), "no-store");
  return r.json();
};

test("sin Supabase: nada listo y no llama a ningún servidor", async () => {
  setEnv({});
  let calls = 0;
  globalThis.fetch = async () => (calls++, new Response("{}"));
  const s = await read();
  assert.equal(s.supabase, false);
  assert.equal(s.tablas, false);
  assert.equal(s.listo, false);
  assert.equal(calls, 0);
  globalThis.fetch = realFetch;
});

test("con Supabase, tablas y un revisor: listo; nunca devuelve claves ni correos", async () => {
  setEnv({
    SUPABASE_URL: "https://sb.test",
    SUPABASE_PUBLISHABLE_KEY: "sb_publishable_x",
    SUPABASE_SECRET_KEY: "sb_secret_y",
    GM_ADMIN_EMAILS: " revisor@ejemplo.cl ",
    YOUTUBE_API_KEY: "clave-yt",
  });
  const seen = [];
  globalThis.fetch = async (url, init) => {
    seen.push(url);
    assert.equal(init.headers.apikey, "sb_secret_y");
    return new Response("[]", { status: 200 });
  };
  const s = await read();
  assert.deepEqual(
    {
      supabase: s.supabase,
      tablas: s.tablas,
      revisores: s.revisores,
      youtube: s.youtube,
      cobro: s.cobro,
      listo: s.listo,
    },
    { supabase: true, tablas: true, revisores: true, youtube: true, cobro: false, listo: true },
  );
  assert.ok(
    seen.every((u) => u.includes("limit=0")),
    "no trae filas",
  );
  const txt = JSON.stringify(s);
  for (const secret of ["sb_secret_y", "sb_publishable_x", "revisor@ejemplo.cl", "clave-yt", "sb.test"])
    assert.ok(!txt.includes(secret), "no expone " + secret);
  globalThis.fetch = realFetch;
});

test("falta una tabla (schema.sql sin ejecutar) o el revisor: no está listo y dice cuál", async () => {
  setEnv({
    SUPABASE_URL: "https://sb.test",
    SUPABASE_PUBLISHABLE_KEY: "p",
    SUPABASE_SECRET_KEY: "s",
    GM_ADMIN_EMAILS: "no-es-correo",
  });
  globalThis.fetch = async (url) => new Response("{}", { status: url.includes("artist_subs") ? 404 : 200 });
  const s = await read();
  assert.equal(s.tablas, false);
  assert.equal(s.detalleTablas.artist_subs, false);
  assert.equal(s.detalleTablas.artist_profiles, true);
  assert.equal(s.revisores, false);
  assert.equal(s.listo, false);
  globalThis.fetch = async () => {
    throw new Error("sin red");
  };
  assert.equal((await read()).tablas, false);
  globalThis.fetch = realFetch;
  setEnv({});
});
