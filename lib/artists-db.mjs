// Membresía de artistas: lectura y escritura en Supabase (tablas artist_profiles y artist_subs de
// supabase/schema.sql). Solo el servidor usa la clave secreta; el navegador nunca ve otra cuenta.
import { env, billingEnabled, sbFetch } from "./billing.mjs";

const q = encodeURIComponent;
async function ok(r, what) {
  if (!r.ok) throw new Error(what + " " + r.status + " " + (await r.text()));
  return r.status === 204 ? null : r.json();
}

export async function getProfile(userId) {
  const rows = await ok(await sbFetch(`/rest/v1/artist_profiles?select=*&user_id=eq.${q(userId)}`), "artist_profiles");
  return rows[0] || null;
}

// ¿Otro artista ya usa esta dirección?
export async function slugTaken(slug, userId) {
  const rows = await ok(
    await sbFetch(`/rest/v1/artist_profiles?select=user_id&slug=eq.${q(slug)}&user_id=neq.${q(userId)}`),
    "artist_profiles",
  );
  return rows.length > 0;
}

// Crea o actualiza el perfil de una cuenta (patch: columnas de artist_profiles)
export async function saveProfile(userId, patch) {
  const rows = await ok(
    await sbFetch("/rest/v1/artist_profiles?on_conflict=user_id", {
      method: "POST",
      headers: { prefer: "resolution=merge-duplicates,return=representation" },
      body: JSON.stringify({ user_id: userId, ...patch, updated_at: new Date().toISOString() }),
    }),
    "artist_profiles",
  );
  return rows[0];
}

export async function getSub(userId) {
  const rows = await ok(await sbFetch(`/rest/v1/artist_subs?select=*&user_id=eq.${q(userId)}`), "artist_subs");
  return rows[0] || null;
}

// Durante la beta (cobro apagado) la membresía de artista no se cobra: todos pueden enviar su perfil.
export async function artistActive(userId) {
  if (!billingEnabled()) return true;
  return !!(await getSub(userId))?.active;
}

// Perfiles publicados: con una versión aprobada, sin suspender, con ubicación y, si el cobro está
// activo, con la membresía al día
export async function listApproved() {
  const rows = await ok(
    await sbFetch(
      "/rest/v1/artist_profiles?select=user_id,slug,data,lat,lng,approved_at&approved_at=not.is.null&status=neq.suspended&lat=not.is.null&order=approved_at.desc&limit=2000",
    ),
    "artist_profiles",
  );
  if (!billingEnabled() || !rows.length) return rows;
  const subs = await ok(await sbFetch("/rest/v1/artist_subs?select=user_id&active=is.true&limit=5000"), "artist_subs");
  const on = new Set(subs.map((s) => s.user_id));
  return rows.filter((r) => on.has(r.user_id));
}

export async function listByStatus(status) {
  return ok(
    await sbFetch(
      `/rest/v1/artist_profiles?select=user_id,slug,draft,data,status,review_note,lat,lng,submitted_at,updated_at&status=eq.${q(status)}&order=submitted_at.asc.nullslast&limit=200`,
    ),
    "artist_profiles",
  );
}

export async function updateProfile(userId, patch) {
  const rows = await ok(
    await sbFetch(`/rest/v1/artist_profiles?user_id=eq.${q(userId)}`, {
      method: "PATCH",
      headers: { prefer: "return=representation" },
      body: JSON.stringify({ ...patch, updated_at: new Date().toISOString() }),
    }),
    "artist_profiles",
  );
  return rows[0] || null;
}

export async function upsertArtistSub(m) {
  const r = await sbFetch("/rest/v1/rpc/upsert_artist_sub", { method: "POST", body: JSON.stringify({ m }) });
  return (await ok(r, "artist_subs")) === true;
}

// Quien revisa los perfiles: correos de GM_ADMIN_EMAILS (separados por coma), con su cuenta de Supabase
export const isAdmin = (email) =>
  !!email &&
  env("GM_ADMIN_EMAILS")
    .toLowerCase()
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)
    .includes(String(email).toLowerCase());
