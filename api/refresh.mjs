// Renueva la sesión del panel de artistas (el acceso de Supabase dura una hora).
import { json, sbPublic } from "../lib/billing.mjs";
import { readJson } from "../lib/http.mjs";

export async function POST(request) {
  const b = await readJson(request, 2048);
  const token = b && typeof b.refresh_token === "string" ? b.refresh_token.slice(0, 512) : "";
  if (!token) return json(400, { error: "Falta la sesión." });
  const r = await sbPublic("/auth/v1/token?grant_type=refresh_token", {
    method: "POST",
    body: JSON.stringify({ refresh_token: token }),
  });
  if (!r.ok) return json(401, { error: "Tu sesión venció. Vuelve a entrar con tu correo." });
  const s = await r.json();
  return json(200, { access_token: s.access_token, refresh_token: s.refresh_token, expires_at: s.expires_at });
}
