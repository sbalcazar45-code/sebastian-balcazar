// Punto de entrada en Cloudflare Workers.
// Los archivos de dist/ (páginas, JS, CSS, biblioteca) los sirve Cloudflare directamente, con las
// cabeceras de public/_headers. Este código solo atiende /api/* (ver run_worker_first en wrangler.jsonc)
// y llama a las mismas funciones de api/ que usaba Vercel: reciben un Request y devuelven un Response.
import * as artista from "../api/artista.mjs";
import * as artistas from "../api/artistas.mjs";
import * as artistasAdmin from "../api/artistas-admin.mjs";
import * as buscar from "../api/buscar.mjs";
import * as checkout from "../api/checkout.mjs";
import * as config from "../api/config.mjs";
import * as ficha from "../api/ficha.mjs";
import * as login from "../api/login.mjs";
import * as musica from "../api/musica.mjs";
import * as polarWebhook from "../api/polar-webhook.mjs";
import * as refresh from "../api/refresh.mjs";
import * as waitlist from "../api/waitlist.mjs";
import { normQ } from "../lib/youtube.mjs";
import { buildQuery } from "../lib/youtube-music.mjs";
import { COST, limitedResponse, readLimits } from "../lib/quota.mjs";

// el Durable Object del cupo de YouTube (wrangler.jsonc) se exporta desde el módulo principal
export { QuotaCounter } from "./quota.mjs";

const ROUTES = {
  artista,
  artistas,
  "artistas-admin": artistasAdmin,
  buscar,
  checkout,
  config,
  ficha,
  login,
  musica,
  "polar-webhook": polarWebhook,
  refresh,
  waitlist,
};
const METHODS = ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"];

// Cabeceras de seguridad para las respuestas de la API (las de los archivos están en public/_headers)
const SECURITY = {
  "x-content-type-options": "nosniff",
  "referrer-policy": "strict-origin-when-cross-origin",
  "x-frame-options": "SAMEORIGIN",
  "strict-transport-security": "max-age=63072000; includeSubDomains",
};
const secure = (res) => {
  const out = new Response(res.body, res);
  for (const [k, v] of Object.entries(SECURITY)) out.headers.set(k, v);
  return out;
};

// Las funciones de api/ leen la configuración de process.env (como en Vercel).
// En Workers llega en `env`: se copian las variables de texto (claves de Polar y Supabase).
function loadEnv(env) {
  for (const [k, v] of Object.entries(env)) if (typeof v === "string") process.env[k] = v;
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const m = url.pathname.match(/^\/api\/([a-z-]+)\/?$/);
    const route = m && Object.hasOwn(ROUTES, m[1]) ? ROUTES[m[1]] : null;
    if (!route) {
      // fuera de /api/* responde la página de archivos (incluida su página 404)
      return url.pathname.startsWith("/api/")
        ? secure(Response.json({ error: "No existe." }, { status: 404 }))
        : env.ASSETS.fetch(request);
    }
    // HEAD sin función propia se responde con la de GET y sin cuerpo (monitores, vistas previas de enlaces)
    const head = request.method === "HEAD" && !route.HEAD && !!route.GET;
    const method = head ? "GET" : request.method;
    const handler = route[method];
    if (!handler)
      return secure(
        new Response("Método no permitido", {
          status: 405,
          headers: { allow: allowed(route).join(", ") },
        }),
      );
    loadEnv(env);
    const res = await respond(m[1], method, handler, request, url, ctx, env);
    return secure(head ? new Response(null, res) : res);
  },
};

const allowed = (route) => {
  const list = METHODS.filter((x) => route[x]);
  if (route.GET && !route.HEAD) list.splice(list.indexOf("GET") + 1, 0, "HEAD");
  return list;
};

// Respuestas que se guardan en la caché, cada una según su Cache-Control: la ficha (una semana), la
// lista pública de artistas (5 minutos), la
// búsqueda en YouTube y en YouTube Music (un día), los fallos de Wikidata o YouTube (60 s, para no consultarlos en cada
// visita mientras están caídos) y el cupo diario de YouTube agotado (10 min).
const CACHEABLE = (res) =>
  res.ok || res.status === 502 || (res.status === 503 && /s-maxage/.test(res.headers.get("cache-control") || ""));
// clave de la caché: la búsqueda normalizada, así «Bad Bunny» y «bad  bunny» gastan una sola consulta
const cacheKey = (name, url) => {
  if (name === "musica") {
    const p = url.searchParams,
      q = buildQuery({ q: p.get("q"), artist: p.get("artist"), genre: p.get("genre"), max: p.get("n") });
    return new URL(url.pathname + "?" + (q ? q.key : ""), url.origin).toString();
  }
  if (name !== "buscar") return url.toString();
  const u = new URL(url.pathname, url.origin);
  u.searchParams.set("q", normQ(url.searchParams.get("q")));
  return u.toString();
};

// Antes de una búsqueda nueva en YouTube (no guardada en la caché) se reserva su cupo en el
// contador (lib/quota.mjs): por conexión y por día. Devuelve la respuesta de rechazo, o null para
// seguir. Sin contador (pruebas locales, Vercel), sin clave o con una búsqueda inválida (que la
// función rechaza sin llamar a YouTube) no se cuenta nada. Si el contador falla, la búsqueda sigue:
// el cupo propio de YouTube es el último freno.
async function guard(name, request, url, env) {
  if (!env.QUOTA || !process.env.YOUTUBE_API_KEY) return null;
  const p = url.searchParams;
  const valid =
    name === "musica"
      ? !!buildQuery({ q: p.get("q"), artist: p.get("artist"), genre: p.get("genre"), max: p.get("n") })
      : normQ(p.get("q")).length >= 2;
  if (!valid) return null;
  try {
    const stub = env.QUOTA.get(env.QUOTA.idFromName("youtube"));
    const r = await stub.fetch("https://quota/spend", {
      method: "POST",
      body: JSON.stringify({
        ip: request.headers.get("cf-connecting-ip") || "",
        units: COST[name],
        ...readLimits(env),
      }),
    });
    const d = await r.json();
    return d && d.ok === false ? limitedResponse(d) : null;
  } catch (e) {
    console.error("cupo", e);
    return null;
  }
}

async function respond(name, method, handler, request, url, ctx, env = {}) {
  try {
    // La ficha completa y la búsqueda en YouTube se guardan en la caché de Cloudflare según su
    // Cache-Control: Wikidata y YouTube reciben una consulta por ficha o búsqueda y centro de datos,
    // no una por visita.
    if ((name === "ficha" || name === "buscar" || name === "musica" || name === "artistas") && method === "GET") {
      const cache = caches.default;
      const key = new Request(cacheKey(name, url), { method: "GET" });
      const hit = await cache.match(key);
      if (hit) return hit;
      const block = COST[name] ? await guard(name, request, url, env) : null;
      if (block) {
        // el cupo del día agotado se guarda 10 minutos para esa búsqueda; el límite por conexión, nunca
        if (CACHEABLE(block)) ctx.waitUntil(cache.put(key, block.clone()));
        return block;
      }
      const res = await handler(request);
      if (CACHEABLE(res)) ctx.waitUntil(cache.put(key, res.clone()));
      return res;
    }
    return await handler(request);
  } catch (e) {
    console.error("api", name, e);
    return Response.json({ error: "Error interno." }, { status: 500 });
  }
}
