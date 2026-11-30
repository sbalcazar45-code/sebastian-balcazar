// GLOBMUSIC Plus: utilidades de cobro con Polar (vendedor autorizado) y Supabase (cuentas y miembros).
// El cobro queda apagado hasta que GM_BILLING_ENABLED sea "true" en Vercel.
import crypto from "node:crypto";

export const env = (k, d = "") => (process.env[k] ?? d).trim();
export const billingEnabled = () => env("GM_BILLING_ENABLED") === "true";
export const polarApi = () => (env("POLAR_SERVER", "sandbox") === "production" ? "https://api.polar.sh" : "https://sandbox-api.polar.sh");

export const publicKey = () => pubKey();
export const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });

/* ---------- verificación de webhooks (Standard Webhooks, como los firma Polar) ---------- */
// Polar firma `${webhook-id}.${webhook-timestamp}.${cuerpo}` con HMAC-SHA256 y lo envía en base64 como "v1,<firma>".
// Secretos creados desde el 8-sep-2026: clave = base64 de lo que sigue a "whsec_" (estándar).
// Secretos anteriores: clave = bytes UTF-8 del texto completo "whsec_...". Probamos ambas.
export function webhookKeys(secret) {
  const keys = [];
  if (secret.startsWith("whsec_")) {
    try { const k = Buffer.from(secret.slice(6), "base64"); if (k.length) keys.push(k); } catch {}
  }
  keys.push(Buffer.from(secret, "utf8"));
  return keys;
}

export function verifyWebhook({ id, timestamp, signature, body, secret, now = Date.now(), toleranceSec = 300 }) {
  if (!id || !timestamp || !signature || !secret) return { ok: false, why: "faltan cabeceras o secreto" };
  const ts = Number(timestamp);
  if (!Number.isFinite(ts) || Math.abs(now / 1000 - ts) > toleranceSec) return { ok: false, why: "marca de tiempo fuera de rango" };
  const sent = signature.split(" ").map((s) => s.trim()).filter((s) => s.startsWith("v1,")).map((s) => Buffer.from(s.slice(3), "base64"));
  if (!sent.length) return { ok: false, why: "sin firma v1" };
  const content = `${id}.${timestamp}.${body}`;
  for (const key of webhookKeys(secret)) {
    const mine = crypto.createHmac("sha256", key).update(content).digest();
    if (sent.some((s) => s.length === mine.length && crypto.timingSafeEqual(s, mine))) return { ok: true };
  }
  return { ok: false, why: "firma no coincide" };
}

/* ---------- estado de la membresía a partir de una suscripción de Polar ---------- */
const PLUS_STATUSES = new Set(["active", "trialing"]);
export function memberFromSubscription(sub, eventType) {
  const c = sub.customer || {};
  const userId = c.external_id || sub.metadata?.user_id || null;
  const revoked = eventType === "subscription.revoked";
  return {
    user_id: userId,
    email: c.email || null,
    status: revoked ? "revoked" : sub.status || "unknown",
    plus: !revoked && PLUS_STATUSES.has(sub.status),
    polar_customer_id: sub.customer_id || c.id || null,
    polar_subscription_id: sub.id || null,
    current_period_end: sub.current_period_end || null,
    cancel_at_period_end: !!sub.cancel_at_period_end,
    updated_at: new Date().toISOString(),
  };
}

/* ---------- Supabase (REST) ---------- */
// Supabase tiene claves antiguas (JWT "eyJ...") y nuevas ("sb_secret_..."). Las nuevas van solo en "apikey".
const sbKey = () => env("SUPABASE_SECRET_KEY") || env("SUPABASE_SERVICE_ROLE_KEY");
const pubKey = () => env("SUPABASE_PUBLISHABLE_KEY") || env("SUPABASE_ANON_KEY");
const keyHeaders = (key) => (key.startsWith("eyJ") ? { apikey: key, authorization: "Bearer " + key } : { apikey: key });
const sb = (path, init = {}, key = sbKey()) =>
  fetch(env("SUPABASE_URL") + path, { ...init, headers: { ...keyHeaders(key), "content-type": "application/json", ...(init.headers || {}) } });

export async function userFromToken(token) {
  if (!token) return null;
  const r = await fetch(env("SUPABASE_URL") + "/auth/v1/user", { headers: { apikey: pubKey(), authorization: "Bearer " + token } });
  if (!r.ok) return null;
  const u = await r.json();
  return u && u.id ? { id: u.id, email: u.email } : null;
}

// Guarda cada aviso una sola vez: si Polar lo reintenta, no se procesa dos veces. Queda como respaldo para la contabilidad.
export async function recordEvent(id, type, payload) {
  const r = await sb("/rest/v1/billing_events", { method: "POST", headers: { prefer: "resolution=ignore-duplicates,return=representation" }, body: JSON.stringify({ id, type, payload }) });
  if (!r.ok) throw new Error("billing_events " + r.status + " " + (await r.text()));
  const rows = await r.json();
  return rows.length > 0; // false = ya estaba registrado
}

export async function upsertMember(m) {
  const r = await sb("/rest/v1/members?on_conflict=user_id", { method: "POST", headers: { prefer: "resolution=merge-duplicates" }, body: JSON.stringify(m) });
  if (!r.ok) throw new Error("members " + r.status + " " + (await r.text()));
}
