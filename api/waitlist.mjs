// Lista de espera de GLOBMUSIC Plus: guarda nombre, correo, país y rol en Supabase (tabla waitlist).
// Funciona aunque el cobro esté apagado. Sin Supabase configurado responde 503 y la app avisa.
import { json, supabaseConfigured, joinWaitlist } from "../lib/billing.mjs";

export const ROLES = [
  "Oyente",
  "Artista o banda",
  "Productor o productora",
  "DJ o selector",
  "Sello o colectivo",
  "Medio, radio o curador",
];
const MAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const MIN_FILL_MS = 2500; // un humano tarda más que esto en llenar el formulario

const clean = (v, max) =>
  String(v ?? "")
    .replace(/\p{Cc}/gu, " ") // caracteres de control
    .trim()
    .slice(0, max);

// Valida el formulario. Devuelve { rec } o { error }; { bot: true } si parece automático.
export function parseWaitlist(b, now = Date.now()) {
  if (!b || typeof b !== "object") return { error: "Datos inválidos." };
  // Trampa para bots: campo oculto que una persona no ve ni llena, y tiempo mínimo de llenado.
  if (clean(b.website, 200) || !(now - Number(b.t0) >= MIN_FILL_MS)) return { bot: true };
  const email = clean(b.email, 120).toLowerCase();
  if (!MAIL.test(email)) return { error: "Revisa el correo: debe tener la forma nombre@dominio.com" };
  const country = clean(b.country, 80);
  if (!country) return { error: "Elige tu país." };
  // consentimiento específico para la lista de espera (no es aceptar los términos de uso)
  if (b.consent !== true)
    return { error: "Marca la casilla para autorizar el uso de tus datos en la lista de espera." };
  return {
    rec: {
      email,
      name: clean(b.name, 80),
      country,
      role: ROLES.includes(b.role) ? b.role : "Oyente",
    },
  };
}

export async function POST(request) {
  if (!supabaseConfigured()) return json(503, { error: "La lista de espera no está disponible ahora." });
  const len = Number(request.headers.get("content-length") || 0);
  if (len > 4096) return json(413, { error: "Datos demasiado grandes." });
  let body;
  try {
    body = JSON.parse((await request.text()).slice(0, 4096));
  } catch {
    return json(400, { error: "Datos inválidos." });
  }
  const p = parseWaitlist(body);
  // A un bot se le responde igual que a una persona, para no enseñarle a esquivar la trampa.
  if (p.bot) return json(200, { ok: true });
  if (p.error) return json(400, { error: p.error });
  try {
    await joinWaitlist(p.rec);
  } catch (e) {
    console.error("waitlist", e);
    return json(502, { error: "No pudimos guardar tus datos. Intenta de nuevo en unos minutos." });
  }
  // Misma respuesta si el correo ya estaba: no revela quién está en la lista.
  return json(200, { ok: true });
}
