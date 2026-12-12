// Inicio de sesión sin contraseña: Supabase Auth envía un enlace al correo. Al abrirlo, la persona
// vuelve a /artistas.html con su sesión. Se usa para el panel de artistas.
import { env, json, supabaseUrl, publicKey, sbPublic } from "../lib/billing.mjs";
import { readJson } from "../lib/http.mjs";

const MAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const MIN_FILL_MS = 1500;

export async function POST(request) {
  if (!supabaseUrl() || !publicKey()) return json(503, { error: "El inicio de sesión no está disponible ahora." });
  const b = await readJson(request, 2048);
  if (!b || typeof b !== "object") return json(400, { error: "Datos inválidos." });
  // trampa para bots: campo oculto y tiempo mínimo (se responde igual que a una persona)
  if (String(b.website || "").trim() || !(Date.now() - Number(b.t0) >= MIN_FILL_MS)) return json(200, { ok: true });
  const email = String(b.email || "")
    .trim()
    .toLowerCase()
    .slice(0, 120);
  if (!MAIL.test(email)) return json(400, { error: "Revisa el correo: debe tener la forma nombre@dominio.com" });
  const site = env("SITE_URL", new URL(request.url).origin);
  const r = await sbPublic("/auth/v1/otp?redirect_to=" + encodeURIComponent(site + "/artistas.html"), {
    method: "POST",
    body: JSON.stringify({ email, create_user: true }),
  });
  if (r.status === 429)
    return json(429, { error: "Ya te enviamos un enlace hace poco. Espera un minuto y revisa tu correo." });
  if (!r.ok) {
    console.error("login", r.status, await r.text());
    return json(502, { error: "No pudimos enviar el enlace. Intenta de nuevo en unos minutos." });
  }
  return json(200, { ok: true });
}
