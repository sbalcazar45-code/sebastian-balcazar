// Utilidades comunes para la API de datos de YouTube (las usa lib/youtube-music.mjs): normalizar la
// búsqueda, para que «Bad Bunny» y «  bad bunny » compartan la caché, limpiar títulos, reconocer
// videos oficiales y explicar por qué YouTube rechaza una consulta.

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

// Motivo de un rechazo de la API (cuerpo de error de Google): el «reason» de errors[] y el de details[]
// (ErrorInfo), p. ej. «quotaExceeded», «API_KEY_INVALID», «SERVICE_DISABLED».
export function ytReasons(body) {
  const e = (body && body.error) || {};
  return [...(e.errors || []), ...(e.details || [])].map((x) => x && x.reason).filter(Boolean);
}

// Respuesta de la API cuando YouTube rechaza la consulta: { status, error, cache }.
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
