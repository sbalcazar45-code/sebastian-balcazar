// Utilidades comunes de las funciones de api/: leer el cuerpo JSON con límite y la sesión del usuario.
import { userFromToken } from "./billing.mjs";

// Cuerpo JSON de a lo más `max` bytes; null si es inválido o muy grande
export async function readJson(request, max = 16384) {
  const len = Number(request.headers.get("content-length") || 0);
  if (len > max) return null;
  try {
    const t = await request.text();
    return t.length > max ? null : JSON.parse(t);
  } catch {
    return null;
  }
}

// Usuario de Supabase según el encabezado Authorization: Bearer <token>, o null
export const sessionUser = (request) =>
  userFromToken((request.headers.get("authorization") || "").replace(/^Bearer\s+/i, ""));
