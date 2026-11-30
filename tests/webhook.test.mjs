// Prueba del webhook con Polar y Supabase simulados.
import crypto from "node:crypto";
import assert from "node:assert/strict";

const SECRET = "whsec_" + Buffer.from("clave-de-prueba-123").toString("base64");
Object.assign(process.env, {
  POLAR_WEBHOOK_SECRET: SECRET,
  SUPABASE_URL: "https://sb.test",
  SUPABASE_SERVICE_ROLE_KEY: "srv",
});

// Supabase simulado: billing_events + rpc upsert_member con la misma regla que el SQL.
const events = new Map();
let member = null;
let failUpsertOnce = false;
let lastHeaders = null;
globalThis.fetch = async (url, init = {}) => {
  const u = new URL(url);
  lastHeaders = init.headers || {};
  const ok = (b) => new Response(JSON.stringify(b), { status: 200 });
  if (u.pathname === "/rest/v1/billing_events" && (init.method || "GET") === "GET") {
    const id = decodeURIComponent(u.searchParams.get("id").slice(3));
    return ok(events.has(id) ? [{ id }] : []);
  }
  if (u.pathname === "/rest/v1/billing_events" && init.method === "POST") {
    const b = JSON.parse(init.body);
    if (!events.has(b.id)) events.set(b.id, b);
    return new Response(null, { status: 201 });
  }
  if (u.pathname === "/rest/v1/rpc/upsert_member") {
    if (failUpsertOnce) {
      failUpsertOnce = false;
      return new Response("boom", { status: 500 });
    }
    const { m } = JSON.parse(init.body);
    const apply =
      !member ||
      ((member.polar_modified_at === null || m.polar_modified_at >= member.polar_modified_at) &&
        !(member.plus && !m.plus && member.polar_subscription_id !== m.polar_subscription_id));
    if (apply) member = m;
    return ok(apply);
  }
  throw new Error("fetch inesperado " + url);
};

const { POST } = await import("../api/polar-webhook.mjs");
const USER = "11111111-2222-3333-4444-555555555555";
const key = Buffer.from(SECRET.slice(6), "base64");
let n = 0;
const send = async (type, data, id = "evt_" + ++n) => {
  const body = JSON.stringify({ type, data }),
    ts = String(Math.floor(Date.now() / 1000));
  const sig = "v1," + crypto.createHmac("sha256", key).update(`${id}.${ts}.${body}`).digest("base64");
  const r = await POST(
    new Request("https://x/api/polar-webhook", {
      method: "POST",
      body,
      headers: { "webhook-id": id, "webhook-timestamp": ts, "webhook-signature": sig },
    }),
  );
  return { status: r.status, body: await r.json() };
};
const sub = (o) => ({
  id: "sub_A",
  customer_id: "cus_1",
  customer: { external_id: USER, email: "a@b.c" },
  created_at: "2026-11-01T00:00:00Z",
  ...o,
});

// Arreglo 2: si falla el upsert, el reintento debe procesarse (antes se perdía).
failUpsertOnce = true;
let r = await send("subscription.active", sub({ status: "active", modified_at: "2026-11-01T10:00:00Z" }), "evt_retry");
assert.equal(r.status, 500);
assert.equal(events.has("evt_retry"), false);
assert.equal(member, null);
r = await send("subscription.active", sub({ status: "active", modified_at: "2026-11-01T10:00:00Z" }), "evt_retry");
assert.equal(r.status, 200);
assert.equal(member.plus, true);
assert.equal(events.has("evt_retry"), true);
r = await send("subscription.active", sub({ status: "active" }), "evt_retry");
assert.equal(r.body.repetido, true);
console.log("OK arreglo 2: el reintento tras un fallo se procesa y los duplicados se ignoran");

// Arreglo 3: revocada y luego llega un "updated" viejo: no debe reactivarse.
await send("subscription.revoked", sub({ status: "canceled", modified_at: "2026-11-20T10:00:00Z" }));
assert.equal(member.plus, false);
assert.equal(member.status, "revoked");
r = await send("subscription.updated", sub({ status: "active", modified_at: "2026-11-05T10:00:00Z" }));
assert.equal(r.status, 200);
assert.match(r.body.aviso, /antiguo/);
assert.equal(member.plus, false);
console.log("OK arreglo 3: un aviso viejo no reactiva una suscripción revocada");

// Nueva suscripción B activa; el cierre tardío de A no debe quitarle Plus.
await send("subscription.active", sub({ id: "sub_B", status: "active", modified_at: "2026-11-25T10:00:00Z" }));
assert.equal(member.plus, true);
await send("subscription.canceled", sub({ id: "sub_A", status: "canceled", modified_at: "2026-11-26T10:00:00Z" }));
assert.equal(member.plus, true);
assert.equal(member.polar_subscription_id, "sub_B");
console.log("OK: cerrar una suscripción antigua no le quita Plus a la activa");

// ID externo inválido: 200 con aviso, sin reintentos infinitos.
r = await send("subscription.active", sub({ customer: { external_id: "no-es-uuid" }, status: "active" }));
assert.equal(r.status, 200);
assert.match(r.body.aviso, /sin usuario/);
console.log("OK: un ID de usuario inválido no bloquea la cola de avisos");

// Claves de Supabase: las nuevas (sb_secret_...) van solo en "apikey"; las antiguas (JWT eyJ...) también como Bearer.
process.env.SUPABASE_SECRET_KEY = "sb_secret_prueba";
await send("subscription.active", sub({ status: "active", modified_at: "2026-11-27T10:00:00Z" }));
assert.equal(lastHeaders.apikey, "sb_secret_prueba");
assert.equal(lastHeaders.authorization, undefined);
delete process.env.SUPABASE_SECRET_KEY;
process.env.SUPABASE_SERVICE_ROLE_KEY = "eyJantigua";
await send("subscription.active", sub({ status: "active", modified_at: "2026-11-28T10:00:00Z" }));
assert.equal(lastHeaders.apikey, "eyJantigua");
assert.equal(lastHeaders.authorization, "Bearer eyJantigua");
console.log("OK: claves nuevas solo en apikey; claves antiguas también como Bearer");
