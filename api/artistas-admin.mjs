// Revisión de perfiles de artistas, solo para los correos de GM_ADMIN_EMAILS.
// GET ?estado=pending|approved|rejected|suspended|draft · POST { user_id, action, note, lat, lng }
// action: approve (publica el borrador, con la ubicación de la ciudad), reject (con motivo),
// suspend (deja de publicarse) o geo (sugiere la ubicación de la ciudad con OpenStreetMap).
import { env, json, supabaseConfigured } from "../lib/billing.mjs";
import { readJson, sessionUser } from "../lib/http.mjs";
import { listByStatus, getProfile, updateProfile, isAdmin } from "../lib/artists-db.mjs";
import { checkProfile } from "../src/lib/artists.js";

const STATES = ["pending", "approved", "rejected", "suspended", "draft"];
const UUID = /^[0-9a-f-]{36}$/i;
// la ciudad, no un punto exacto: dos decimales son unos 1 km
const r2 = (n) => Math.round(n * 100) / 100;

async function admin(request) {
  if (!supabaseConfigured()) return { res: json(503, { error: "No disponible." }) };
  const user = await sessionUser(request);
  if (!user) return { res: json(401, { error: "Tu sesión venció. Vuelve a entrar con tu correo." }) };
  if (!isAdmin(user.email)) return { res: json(403, { error: "Esta sección es solo para el equipo de GLOBMUSIC." }) };
  return { user };
}

export async function GET(request) {
  const { res } = await admin(request);
  if (res) return res;
  const st = new URL(request.url).searchParams.get("estado") || "pending";
  if (!STATES.includes(st)) return json(400, { error: "Estado desconocido." });
  return json(200, { list: await listByStatus(st) });
}

// Centro de la ciudad según OpenStreetMap (Nominatim), redondeado
export async function geocode(city, country) {
  const u = new URL("https://nominatim.openstreetmap.org/search");
  u.searchParams.set("format", "jsonv2");
  u.searchParams.set("limit", "1");
  u.searchParams.set("city", city);
  u.searchParams.set("country", country);
  u.searchParams.set("accept-language", "es");
  const r = await fetch(u, { headers: { "user-agent": `GLOBMUSIC/1.0 (+${env("SITE_URL", "https://globmusic")})` } });
  if (!r.ok) return null;
  const [hit] = await r.json();
  return hit ? { lat: r2(+hit.lat), lng: r2(+hit.lon), label: hit.display_name } : null;
}

export async function POST(request) {
  const { res } = await admin(request);
  if (res) return res;
  const b = await readJson(request, 2048);
  if (!b || !UUID.test(b.user_id || "")) return json(400, { error: "Datos inválidos." });
  const row = await getProfile(b.user_id);
  if (!row) return json(404, { error: "No existe ese perfil." });
  const note = String(b.note || "")
    .trim()
    .slice(0, 400);
  if (b.action === "geo") {
    const g = await geocode(row.draft?.city || "", row.draft?.country || "");
    return g ? json(200, g) : json(404, { error: "No encontré esa ciudad. Escribe la ubicación a mano." });
  }
  if (b.action === "approve") {
    const lat = Number(b.lat),
      lng = Number(b.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180)
      return json(400, { error: "Falta la ubicación de la ciudad (latitud y longitud)." });
    const { profile, errors } = checkProfile(row.draft, { submit: true });
    if (errors.length) return json(400, { error: "El perfil no está completo: " + errors[0] });
    const now = new Date().toISOString();
    return json(200, {
      ok: true,
      row: await updateProfile(b.user_id, {
        data: profile,
        status: "approved",
        review_note: note,
        lat: r2(lat),
        lng: r2(lng),
        approved_at: now,
      }),
    });
  }
  if (b.action === "reject") {
    if (!note) return json(400, { error: "Escribe el motivo: el artista lo verá en su panel." });
    return json(200, { ok: true, row: await updateProfile(b.user_id, { status: "rejected", review_note: note }) });
  }
  if (b.action === "suspend")
    return json(200, { ok: true, row: await updateProfile(b.user_id, { status: "suspended", review_note: note }) });
  return json(400, { error: "Acción desconocida." });
}
