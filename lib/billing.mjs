// GLOBMUSIC Plus: utilidades de cobro con Polar (vendedor autorizado) y Supabase (cuentas y miembros).
// El cobro queda apagado hasta que GM_BILLING_ENABLED sea "true" en el Worker de Cloudflare.
import crypto from "node:crypto";

export const env = (k, d = "") => (process.env[k] ?? d).trim();
export const billingEnabled = () => env("GM_BILLING_ENABLED") === "true";
export const polarApi = () =>
  env("POLAR_SERVER", "sandbox") === "production" ? "https://api.polar.sh" : "https://sandbox-api.polar.sh";

export const json = (status, body) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });

/* ---------- verificación de webhooks (Standard Webhooks, como los firma Polar) ---------- */
// Polar firma `${webhook-id}.${webhook-timestamp}.${cuerpo}` con HMAC-SHA256 y lo envía en base64 como "v1,<firma>".
// Secretos creados desde el 8-sep-2026: clave = base64 de lo que sigue a "whsec_" (estándar).
// Secretos anteriores: clave = bytes UTF-8 del texto completo "whsec_...". Probamos ambas.
export function webhookKeys(secret) {
  const keys = [];
  if (secret.startsWith("whsec_")) {
    try {
      const k = Buffer.from(secret.slice(6), "base64");
      if (k.length) keys.push(k);
    } catch {}
  }
  keys.push(Buffer.from(secret, "utf8"));
  return keys;
}

export function verifyWebhook({ id, timestamp, signature, body, secret, now = Date.now(), toleranceSec = 300 }) {
  if (!id || !timestamp || !signature || !secret) return { ok: false, why: "faltan cabeceras o secreto" };
  const ts = Number(timestamp);
  if (!Number.isFinite(ts) || Math.abs(now / 1000 - ts) > toleranceSec)
    return { ok: false, why: "marca de tiempo fuera de rango" };
  const sent = signature
    .split(" ")
    .map((s) => s.trim())
    .filter((s) => s.startsWith("v1,"))
    .map((s) => Buffer.from(s.slice(3), "base64"));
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
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function memberFromSubscription(sub, eventType) {
  const c = sub.customer || {};
  const rawId = c.external_id || sub.metadata?.user_id || null;
  const userId = rawId && UUID.test(rawId) ? rawId : null; // un ID inválido haría fallar el insert para siempre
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
    // Momento del cambio según Polar: sirve para descartar avisos que llegan fuera de orden.
    polar_modified_at: sub.modified_at || sub.created_at || null,
  };
}

/* ---------- Supabase (REST) ---------- */
// URL base del proyecto. Acepta también la que muestra el panel de Supabase con "/rest/v1/" al final.
export const supabaseUrl = () =>
  env("SUPABASE_URL")
    .replace(/\/+$/, "")
    .replace(/\/(rest|auth)\/v1$/, "");
// Supabase tiene claves antiguas (JWT "eyJ...") y nuevas ("sb_secret_..."). Las nuevas van solo en "apikey".
const sbKey = () => env("SUPABASE_SECRET_KEY") || env("SUPABASE_SERVICE_ROLE_KEY");
const pubKey = () => env("SUPABASE_PUBLISHABLE_KEY") || env("SUPABASE_ANON_KEY");
export const publicKey = () => pubKey();
const keyHeaders = (key) => (key.startsWith("eyJ") ? { apikey: key, authorization: "Bearer " + key } : { apikey: key });
const sb = (path, init = {}, key = sbKey()) =>
  fetch(supabaseUrl() + path, {
    ...init,
    headers: { ...keyHeaders(key), "content-type": "application/json", ...(init.headers || {}) },
  });

// para las demás funciones del servidor (lib/artists-db.mjs): REST de Supabase con la clave secreta
export const sbFetch = (path, init) => sb(path, init);
// lo mismo con la clave pública (inicio de sesión de Supabase Auth)
export const sbPublic = (path, init) => sb(path, init, pubKey());

export async function userFromToken(token) {
  if (!token) return null;
  const r = await fetch(supabaseUrl() + "/auth/v1/user", {
    headers: { apikey: pubKey(), authorization: "Bearer " + token },
  });
  if (!r.ok) return null;
  const u = await r.json();
  return u && u.id ? { id: u.id, email: u.email } : null;
}

// ¿Este aviso ya se procesó completo? Solo se registra en billing_events DESPUÉS de procesarlo,
// así un fallo a medias no lo marca como visto y el reintento de Polar sí se procesa.
export async function eventSeen(id) {
  const r = await sb("/rest/v1/billing_events?select=id&id=eq." + encodeURIComponent(id));
  if (!r.ok) throw new Error("billing_events " + r.status + " " + (await r.text()));
  return (await r.json()).length > 0;
}

// Registra el aviso ya procesado. Respaldo para la contabilidad. Si llega duplicado en paralelo, se ignora.
export async function recordEvent(id, type, payload) {
  const r = await sb("/rest/v1/billing_events", {
    method: "POST",
    headers: { prefer: "resolution=ignore-duplicates,return=minimal" },
    body: JSON.stringify({ id, type, payload }),
  });
  if (!r.ok) throw new Error("billing_events " + r.status + " " + (await r.text()));
}

export const supabaseConfigured = () => !!(supabaseUrl() && sbKey());

// Suma (o actualiza) una persona en la lista de espera. El correo es único: repetirlo actualiza sus datos.
export async function joinWaitlist(rec) {
  const r = await sb("/rest/v1/waitlist?on_conflict=email", {
    method: "POST",
    headers: { prefer: "resolution=merge-duplicates,return=minimal" },
    body: JSON.stringify({ ...rec, updated_at: new Date().toISOString() }),
  });
  if (!r.ok) throw new Error("waitlist " + r.status + " " + (await r.text()));
}

// Actualiza la membresía solo si el aviso no es más antiguo que lo guardado (función upsert_member en schema.sql).
// Devuelve false si se descartó por llegar fuera de orden.
export async function upsertMember(m) {
  const r = await sb("/rest/v1/rpc/upsert_member", { method: "POST", body: JSON.stringify({ m }) });
  if (!r.ok) throw new Error("members " + r.status + " " + (await r.text()));
  return (await r.json()) === true;
}
