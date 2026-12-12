// Panel del artista: leer y guardar su perfil, y enviarlo a revisión.
// GET: perfil propio · PUT { profile }: guarda el borrador · POST { action: "submit" }: a revisión.
import { json, billingEnabled, supabaseConfigured } from "../lib/billing.mjs";
import { readJson, sessionUser } from "../lib/http.mjs";
import { getProfile, saveProfile, slugTaken, getSub, artistActive, isAdmin } from "../lib/artists-db.mjs";
import { checkProfile, slugify } from "../src/lib/artists.js";

const view = (row) =>
  row && {
    slug: row.slug,
    draft: row.draft || {},
    published: !!row.approved_at && row.status !== "suspended",
    status: row.status,
    note: row.review_note || "",
  };

async function auth(request) {
  if (!supabaseConfigured()) return { res: json(503, { error: "El panel de artistas no está disponible ahora." }) };
  const user = await sessionUser(request);
  return user ? { user } : { res: json(401, { error: "Tu sesión venció. Vuelve a entrar con tu correo." }) };
}

export async function GET(request) {
  const { user, res } = await auth(request);
  if (res) return res;
  const [row, sub] = await Promise.all([getProfile(user.id), getSub(user.id)]);
  return json(200, {
    email: user.email,
    profile: view(row),
    billing: billingEnabled(),
    member: billingEnabled() ? !!sub?.active : true,
    renews: sub?.current_period_end || null,
    admin: isAdmin(user.email),
  });
}

// dirección libre a partir del nombre: «nombre», «nombre-2»…
async function freeSlug(name, userId) {
  const base = slugify(name) || "artista";
  for (let i = 1; i <= 20; i++) {
    const s = i === 1 ? base : `${base.slice(0, 36)}-${i}`;
    if (s.length >= 2 && !(await slugTaken(s, userId))) return s;
  }
  return `${base.slice(0, 30)}-${userId.slice(0, 6)}`;
}

export async function PUT(request) {
  const { user, res } = await auth(request);
  if (res) return res;
  const b = await readJson(request);
  if (!b || typeof b.profile !== "object") return json(400, { error: "Datos inválidos." });
  const { profile, errors } = checkProfile(b.profile);
  if (errors.length) return json(400, { error: errors[0], errors });
  const row = await getProfile(user.id);
  // la dirección pública se fija al publicar por primera vez; antes sigue al nombre
  const slug = row?.approved_at ? row.slug : profile.name ? await freeSlug(profile.name, user.id) : row?.slug || null;
  // un cambio vuelve a «borrador»: hay que enviarlo de nuevo a revisión (lo publicado sigue igual)
  const status = row?.status === "suspended" ? "suspended" : "draft";
  const saved = await saveProfile(user.id, { draft: profile, slug, status });
  return json(200, { ok: true, profile: view(saved) });
}

export async function POST(request) {
  const { user, res } = await auth(request);
  if (res) return res;
  const b = await readJson(request, 1024);
  if (!b || b.action !== "submit") return json(400, { error: "Acción desconocida." });
  const row = await getProfile(user.id);
  if (!row) return json(400, { error: "Primero guarda tu perfil." });
  if (row.status === "suspended") return json(403, { error: "Tu perfil está suspendido. Escríbenos para revisarlo." });
  if (row.status === "pending") return json(200, { ok: true, profile: view(row) });
  const { errors } = checkProfile(row.draft, { submit: true });
  if (errors.length) return json(400, { error: errors[0], errors });
  if (!(await artistActive(user.id)))
    return json(402, { error: "Activa tu membresía de artista para publicar tu perfil.", pay: true });
  const saved = await saveProfile(user.id, { status: "pending", submitted_at: new Date().toISOString() });
  return json(200, { ok: true, profile: view(saved) });
}
