// youtubeMusicService (navegador): busca canciones de YouTube Music a través de /api/musica, que
// consulta la API oficial de YouTube desde el servidor (la clave nunca llega al navegador).
// Las canciones suenan con el reproductor oficial de YouTube (IFrame) de la app, con su ID.
//
// Privacidad: `cover` es una imagen de i.ytimg.com (Google). Igual que los videos, mostrarla conecta
// con Google, así que la app solo debe pintarla después de que la persona acepte YouTube.

/**
 * @typedef {object} Song
 * @property {string} id         ID del video de YouTube (11 caracteres), para el reproductor
 * @property {string} title      nombre de la canción
 * @property {string} artist     artista o artistas, separados por coma
 * @property {string} album      disco, si el sello lo informa ("" si no)
 * @property {number} year       año de lanzamiento (0 si no se sabe)
 * @property {boolean} yearApprox true si el año es el de subida del video, no el de lanzamiento
 * @property {string} cover      carátula (URL de i.ytimg.com)
 * @property {number} duration   duración en segundos
 * @property {boolean} official  subido por el artista o su sello («Artista - Topic», VEVO…)
 * @property {string} url        la canción en music.youtube.com
 */

/**
 * Busca canciones por nombre, artista o género (al menos uno).
 * @param {{ q?: string, artist?: string, genre?: string, max?: number }} opts
 * @param {{ signal?: AbortSignal }} [init]
 * @returns {Promise<Song[]>} lanza un Error con el mensaje del servidor si la búsqueda falla
 */
export async function searchSongs({ q = "", artist = "", genre = "", max } = {}, { signal } = {}) {
  const p = new URLSearchParams();
  if (q) p.set("q", q);
  if (artist) p.set("artist", artist);
  if (genre) p.set("genre", genre);
  if (max) p.set("n", String(max));
  const r = await fetch("/api/musica?" + p, { signal });
  const body = await r.json().catch(() => ({}));
  if (!r.ok) throw new SearchError(body.error || "No se pudo buscar en YouTube Music.", r.status, retryOf(r, body));
  return body.items || [];
}

/**
 * Error de búsqueda. `retry` (segundos) solo viene cuando el servidor frenó por el límite de
 * búsquedas (por conexión o del día): hasta entonces no tiene sentido volver a pedir.
 */
export class SearchError extends Error {
  constructor(message, status, retry = 0) {
    super(message);
    this.status = status;
    this.retry = retry;
  }
}
const retryOf = (r, body) => {
  if (!body.limit) return 0;
  const s = Number.parseInt(r.headers.get("retry-after"), 10);
  return Number.isFinite(s) && s > 0 ? Math.min(s, 86400) : 60;
};

/**
 * Tramo de previsualización de una canción: `len` segundos que empiezan cerca del 35 % (suele ser el
 * coro), sin pasarse del final. Para el reproductor de YouTube: loadVideoById({ videoId, startSeconds,
 * endSeconds }). Canciones cortas o sin duración: desde el inicio.
 * @param {number} duration segundos
 * @param {number} [len=30]
 * @returns {{ start: number, end: number }}
 */
export function previewWindow(duration, len = 30) {
  const d = Math.max(0, Math.floor(+duration || 0));
  if (!d) return { start: 0, end: len };
  if (d <= len) return { start: 0, end: d };
  const start = Math.min(Math.round(d * 0.35), d - len);
  return { start, end: start + len };
}

export const youtubeMusicService = { searchSongs, previewWindow };
