// Límite de búsquedas en YouTube (punto C1 del backlog).
// Cada búsqueda nueva (no guardada en la caché) gasta cupo de la API de YouTube: 101 unidades en
// /api/musica (search.list 100 + videos.list 1) y 100 en /api/buscar. El cupo diario gratuito es de
// 10.000 unidades (unas 99 búsquedas) y se renueva a medianoche de California.
// Dos límites, los dos configurables:
//   · por conexión: YT_SEARCHES_PER_IP búsquedas nuevas por hora (20 por defecto);
//   · diario: YT_DAILY_BUDGET unidades por día (9.000 por defecto; deja margen al cupo real).
// La lógica vive aquí, sin depender de Cloudflare, para probarla en Node; worker/quota.mjs la
// envuelve en un Durable Object (un solo contador para todo el mundo, sin carreras).
// Privacidad: la IP no se guarda. En memoria queda solo un hash con sal aleatoria, que se pierde
// al apagarse el contador; en el almacenamiento queda solo el total de unidades del día.

export const COST = { musica: 101, buscar: 100 };
export const DEFAULTS = { budget: 9000, perIp: 20 };
const HOUR = 3600e3;
const MAX_IPS = 5000; // tope de conexiones recordadas en memoria

const int = (v, d) => {
  const n = Number.parseInt(v, 10);
  return Number.isFinite(n) && n >= 0 ? n : d;
};
/** Límites desde las variables de entorno (texto), con los valores por defecto. */
export const readLimits = (env = {}) => ({
  budget: int(env.YT_DAILY_BUDGET, DEFAULTS.budget),
  perIp: int(env.YT_SEARCHES_PER_IP, DEFAULTS.perIp),
});

const PT = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Los_Angeles",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});
/** Día del cupo de YouTube (AAAA-MM-DD en hora de California). */
export const ptDay = (now) => PT.format(now);

/** Segundos que faltan para la medianoche de California (cuando YouTube renueva el cupo). */
export function secsToPtMidnight(now) {
  const t = +now;
  // la medianoche está entre 1 y 25 horas más adelante (cambio de horario incluido): se busca la
  // primera hora en punto con otro día y luego el minuto exacto
  let h = Math.ceil(t / HOUR) * HOUR;
  const day = ptDay(t);
  while (ptDay(h) === day) h += HOUR;
  let m = h - HOUR;
  while (ptDay(m) === day) m += 60e3;
  return Math.max(60, Math.ceil((m - t) / 1000));
}

async function sha(text) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(d).slice(0, 12)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * Contador de cupo. `storage` tiene get/put/delete (el almacenamiento de un Durable Object o un Map
 * envuelto en las pruebas). Las llamadas no se superponen: el Durable Object las atiende de a una.
 */
export class Quota {
  constructor(storage, { now = () => Date.now(), salt = crypto.randomUUID() } = {}) {
    this.storage = storage;
    this.now = now;
    this.salt = salt;
    this.day = "";
    this.used = 0;
    this.ips = new Map(); // hash → { hour, n }
  }

  async load(day) {
    if (this.day === day) return;
    const prev = this.day;
    this.day = day;
    this.used = int(await this.storage.get("used:" + day), 0);
    if (prev) await this.storage.delete("used:" + prev);
  }

  /**
   * Reserva el cupo de una búsqueda nueva.
   * @param {{ ip?: string, units: number, budget: number, perIp: number }} req
   * @returns {Promise<{ ok: true, used: number } | { ok: false, reason: "ip" | "budget", retry: number }>}
   */
  async spend({ ip = "", units, budget, perIp }) {
    const t = this.now();
    await this.load(ptDay(t));
    const hour = Math.floor(t / HOUR);
    const key = ip ? await sha(this.salt + ip) : "";
    const rec = key ? this.ips.get(key) : null;
    const n = rec && rec.hour === hour ? rec.n : 0;
    if (key && n >= perIp) return { ok: false, reason: "ip", retry: Math.ceil(((hour + 1) * HOUR - t) / 1000) };
    if (this.used + units > budget) return { ok: false, reason: "budget", retry: secsToPtMidnight(t) };
    this.used += units;
    await this.storage.put("used:" + this.day, this.used);
    if (key) {
      if (this.ips.size >= MAX_IPS && !this.ips.has(key))
        for (const [k, v] of this.ips) if (v.hour !== hour) this.ips.delete(k);
      if (this.ips.size < MAX_IPS || this.ips.has(key)) this.ips.set(key, { hour, n: n + 1 });
    }
    return { ok: true, used: this.used };
  }
}

const MSG = {
  ip: "Hiciste muchas búsquedas nuevas en YouTube en poco rato. Espera un poco: lo que ya se buscó sigue disponible y el mapa funciona igual.",
  budget: "El buscador de YouTube llegó a su límite de hoy. Vuelve mañana; mientras, explora la biblioteca del mapa.",
};
/**
 * Respuesta para una búsqueda frenada. 429 (por conexión) nunca se guarda en la caché compartida;
 * 503 (cupo del día) se guarda 10 minutos para esa misma búsqueda, como el cupo agotado de YouTube.
 */
export function limitedResponse({ reason, retry }) {
  const ip = reason === "ip";
  return new Response(JSON.stringify({ error: MSG[ip ? "ip" : "budget"], limit: ip ? "ip" : "budget" }), {
    status: ip ? 429 : 503,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": ip ? "no-store" : "public, s-maxage=600",
      "retry-after": String(retry),
    },
  });
}
