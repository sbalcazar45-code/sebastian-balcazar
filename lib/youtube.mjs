// Búsqueda de canciones en YouTube (API de datos de YouTube, search.list) para lo que no está en la biblioteca.
// La usa api/buscar.mjs. Cada búsqueda gasta 100 de las 10.000 unidades diarias gratis (unas 100 búsquedas
// al día): por eso la respuesta se guarda un día en la caché de Cloudflare (worker/index.mjs) y la
// consulta se normaliza, para que «Bad Bunny» y «  bad bunny » usen la misma.

export const MAX_Q = 100;
// minúsculas, sin espacios repetidos ni signos que no cambian la búsqueda
export const normQ = (s) =>
  String(s || "")
    .normalize("NFC")
    .toLowerCase()
    .replace(/[\s"'«»“”]+/g, " ")
    .trim()
    .slice(0, MAX_Q)
    .trim();

const ENT = { amp: "&", lt: "<", gt: ">", quot: '"', "#39": "'", apos: "'" };
// la API devuelve títulos con entidades HTML («Rock &amp; Roll»)
export const unhtml = (s) => String(s || "").replace(/&(amp|lt|gt|quot|#39|apos);/g, (_, e) => ENT[e]);

// Videos subidos por el artista o su sello: canales automáticos «Artista - Topic» (los crea YouTube
// con la música que entregan los sellos), canales VEVO y videos «Provided to YouTube by…».
export const isOfficial = (sn) =>
  / - topic$/i.test(sn.channelTitle || "") ||
  /vevo$/i.test(sn.channelTitle || "") ||
  /^provided to youtube by /i.test(sn.description || "");

// resultados de search.list → [{ yt, t, ch, y, of }], primero los oficiales (manteniendo el orden de YouTube)
export function parseSearch(body) {
  const out = [];
  for (const it of (body && body.items) || []) {
    const id = it.id && it.id.videoId,
      sn = it.snippet || {};
    if (!/^[\w-]{11}$/.test(id || "") || sn.liveBroadcastContent === "live") continue;
    out.push({
      yt: id,
      t: unhtml(sn.title),
      ch: unhtml(sn.channelTitle).replace(/ - Topic$/i, ""),
      y: +(sn.publishedAt || "").slice(0, 4) || 0,
      of: isOfficial(sn),
    });
  }
  return [...out.filter((x) => x.of), ...out.filter((x) => !x.of)];
}

export const searchUrl = (q, key) => {
  const u = new URL("https://www.googleapis.com/youtube/v3/search");
  u.search = new URLSearchParams({
    part: "snippet",
    type: "video",
    videoCategoryId: "10", // música
    videoEmbeddable: "true", // solo los que se pueden ver dentro de la app
    safeSearch: "moderate",
    maxResults: "15",
    q,
    key,
  });
  return u.toString();
};

// Motivo de un rechazo de la API (cuerpo de error de Google): el «reason» de errors[] y el de details[]
// (ErrorInfo), p. ej. «quotaExceeded», «API_KEY_INVALID», «SERVICE_DISABLED».
export function ytReasons(body) {
  const e = (body && body.error) || {};
  return [...(e.errors || []), ...(e.details || [])].map((x) => x && x.reason).filter(Boolean);
}

// Respuesta de /api/buscar cuando YouTube rechaza la consulta: { status, error, cache }.
// El cupo agotado se guarda 10 min; los problemas de la clave solo 1 min, para que al corregirla
// la búsqueda vuelva enseguida.
export function ytFailure(httpStatus, body) {
  const why = ytReasons(body).join(" ");
  const conf = (error) => ({ status: 503, error, cache: "public, s-maxage=60" });
  if (/quotaExceeded|dailyLimitExceeded|rateLimitExceeded|RATE_LIMIT_EXCEEDED/.test(why))
    return { status: 503, error: "Se agotaron las búsquedas en YouTube de hoy.", cache: "public, s-maxage=600" };
  if (/API_KEY_INVALID|keyInvalid|API_KEY_EXPIRED/.test(why))
    return conf("La búsqueda en YouTube no está disponible: la clave no es válida.");
  if (/SERVICE_DISABLED|accessNotConfigured/.test(why))
    return conf("La búsqueda en YouTube no está disponible: la API de YouTube no está habilitada.");
  if (/API_KEY_\w*BLOCKED|ipRefererBlocked|forbidden/.test(why) || httpStatus === 403)
    return conf("La búsqueda en YouTube no está disponible: la clave no tiene permiso.");
  return {
    status: 502,
    error: "YouTube no respondió. Intenta de nuevo en unos minutos.",
    cache: "public, s-maxage=60",
  };
}
