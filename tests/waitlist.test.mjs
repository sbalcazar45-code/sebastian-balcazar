// Prueba de la lista de espera con Supabase simulado.
import { test } from "node:test";
import assert from "node:assert/strict";

Object.assign(process.env, { SUPABASE_URL: "https://sb.test/rest/v1/", SUPABASE_SECRET_KEY: "sb_secret_x" });

const rows = new Map();
let calls = 0;
let failNext = false;
globalThis.fetch = async (url, init = {}) => {
  calls++;
  const u = new URL(url);
  assert.equal(u.origin + u.pathname, "https://sb.test/rest/v1/waitlist");
  assert.equal(u.searchParams.get("on_conflict"), "email");
  assert.equal(init.headers.apikey, "sb_secret_x");
  if (failNext) {
    failNext = false;
    return new Response("boom", { status: 500 });
  }
  const b = JSON.parse(init.body);
  rows.set(b.email, { ...rows.get(b.email), ...b });
  return new Response(null, { status: 201 });
};

const { POST, parseWaitlist } = await import("../api/waitlist.mjs");

const T0 = Date.now() - 10_000;
const form = (o = {}) => ({
  name: "Ana",
  email: "Ana@Example.com ",
  country: "Chile",
  role: "DJ o selector",
  consent: true,
  website: "",
  t0: T0,
  ...o,
});
const req = (body) =>
  new Request("https://globmusic.test/api/waitlist", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });

test("valida y normaliza el formulario", () => {
  assert.deepEqual(parseWaitlist(form()).rec, {
    email: "ana@example.com",
    name: "Ana",
    country: "Chile",
    role: "DJ o selector",
  });
  assert.equal(parseWaitlist(form({ role: "<script>" })).rec.role, "Oyente");
  assert.ok(parseWaitlist(form({ email: "no-es-correo" })).error);
  assert.ok(parseWaitlist(form({ country: "" })).error);
  assert.ok(parseWaitlist(form({ consent: false })).error);
  assert.ok(parseWaitlist(form({ website: "http://spam" })).bot);
  assert.ok(parseWaitlist(form({ t0: Date.now() })).bot);
  assert.ok(parseWaitlist(form({ t0: undefined })).bot);
});

test("guarda una vez por correo y no revela si ya estaba", async () => {
  const r1 = await POST(req(form()));
  const r2 = await POST(req(form({ name: "Ana María" })));
  assert.equal(r1.status, 200);
  assert.deepEqual(await r1.json(), await r2.json());
  assert.equal(rows.size, 1);
  assert.equal(rows.get("ana@example.com").name, "Ana María");
});

test("a un bot le responde ok sin guardar nada", async () => {
  const before = calls;
  const r = await POST(req(form({ email: "bot@spam.com", website: "x" })));
  assert.equal(r.status, 200);
  assert.equal(calls, before);
  assert.ok(!rows.has("bot@spam.com"));
});

test("errores: JSON inválido, datos malos y fallo de Supabase", async () => {
  assert.equal((await POST(req("{no json"))).status, 400);
  assert.equal((await POST(req(form({ email: "x" })))).status, 400);
  failNext = true;
  assert.equal((await POST(req(form()))).status, 502);
});

test("sin Supabase configurado responde 503", async () => {
  const saved = process.env.SUPABASE_SECRET_KEY;
  process.env.SUPABASE_SECRET_KEY = "";
  try {
    assert.equal((await POST(req(form()))).status, 503);
  } finally {
    process.env.SUPABASE_SECRET_KEY = saved;
  }
});
