// Sesión del panel de artistas (punto C4 del backlog).
// El token de renovación de Supabase (refresh token, el que dura) vive en una cookie HttpOnly: el
// navegador la manda sola a esta ruta y ningún JavaScript de la página puede leerla, así que un
// script malicioso no podría llevársela. La página solo tiene el token de acceso, en memoria (dura
// una hora).
//   POST /api/refresh { refresh_token }  al entrar con el enlace del correo (o con una sesión guardada
//                                        por la versión anterior): lo cambia por uno nuevo en la cookie
//   POST /api/refresh                    renueva con la cookie
//   DELETE /api/refresh                  cierra la sesión: revoca el token en Supabase y borra la cookie
// Cada renovación rota el token en Supabase y reescribe la cookie. La cookie es SameSite=Strict y
// además se rechaza un Origin ajeno: otro sitio no puede usarla.
import { json, sbPublic } from "../lib/billing.mjs";
import { readJson } from "../lib/http.mjs";

export const COOKIE = "gm_rt";
const MAX_AGE = 30 * 86400;

/** Valor de una cookie del pedido, o "". */
export function readCookie(request, name = COOKIE) {
  for (const part of (request.headers.get("cookie") || "").split(";")) {
    const i = part.indexOf("=");
    if (i > 0 && part.slice(0, i).trim() === name) {
      try {
        return decodeURIComponent(part.slice(i + 1).trim());
      } catch {
        return "";
      }
    }
  }
  return "";
}

/** Cabecera Set-Cookie del token de renovación (vacío y Max-Age=0 para borrarla). */
export const sessionCookie = (value, maxAge = MAX_AGE) =>
  `${COOKIE}=${encodeURIComponent(value)}; Path=/api/refresh; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=Strict`;

const withCookie = (res, cookie) => {
  res.headers.append("set-cookie", cookie);
  return res;
};
// los navegadores mandan Origin en POST y DELETE; si viene, debe ser este mismo sitio
const sameOrigin = (request) => {
  const o = request.headers.get("origin");
  return !o || o === new URL(request.url).origin;
};
const foreign = () => json(403, { error: "Pedido de otro sitio." });
const expired = () =>
  withCookie(json(401, { error: "Tu sesión venció. Vuelve a entrar con tu correo." }), sessionCookie("", 0));

export async function POST(request) {
  if (!sameOrigin(request)) return foreign();
  const b = await readJson(request, 2048);
  const given = b && typeof b.refresh_token === "string" ? b.refresh_token : "";
  const token = (given || readCookie(request)).slice(0, 512);
  if (!token) return expired();
  const r = await sbPublic("/auth/v1/token?grant_type=refresh_token", {
    method: "POST",
    body: JSON.stringify({ refresh_token: token }),
  });
  if (!r.ok) return expired();
  const s = await r.json();
  if (!s.access_token || !s.refresh_token) return expired();
  // el token de renovación nunca vuelve al navegador en el cuerpo: solo en la cookie
  return withCookie(
    json(200, { access_token: s.access_token, expires_at: s.expires_at }),
    sessionCookie(s.refresh_token),
  );
}

export async function DELETE(request) {
  if (!sameOrigin(request)) return foreign();
  const auth = request.headers.get("authorization") || "";
  // revoca la sesión en Supabase (si llega el token de acceso); si falla, igual se borra la cookie
  if (/^Bearer\s+\S+/i.test(auth))
    await sbPublic("/auth/v1/logout?scope=local", { method: "POST", headers: { authorization: auth } }).catch(
      () => null,
    );
  return withCookie(json(200, { ok: true }), sessionCookie("", 0));
}
