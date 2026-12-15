// youtubeMusicService: busca canciones del catálogo musical de YouTube (el mismo de YouTube Music) con
// la API oficial de datos de YouTube v3. Devuelve título, artista, disco, año, carátula y el ID del
// video, que suena con el reproductor oficial de YouTube (IFrame) que ya usa la app.
//
// Por qué la API oficial y no una librería de YouTube Music (ytmusic-api y similares): YouTube Music no
// tiene API pública. Esas librerías imitan la API interna de music.youtube.com, que los términos de
// YouTube no permiten usar, cambia sin aviso y suele bloquear servidores como los de Cloudflare.
//
// Cada búsqueda gasta 101 de las 10.000 unidades diarias gratis: 100 de search.list y 1 de
// videos.list (los detalles de hasta 50 videos). Unas 99 búsquedas al día; la caché de Cloudflare
// guarda cada respuesta un día (worker/index.mjs).
import { normQ, unhtml, isOfficial, ytFailure, ytReasons } from "./youtube.mjs";

const API = "https://www.googleapis.com/youtube/v3/";
export const MAX_RESULTS = 25;

// Temas de música de YouTube (topicId de search.list, lista oficial de la API). Un género que no está
// aquí se busca como texto, así que sirve cualquier género de la app sin agregarlo a mano.
export const GENRE_TOPICS = [
  [/cristian|gospel/, "/m/02mscn"],
  [/clasic|clasica|orquest/, "/m/0ggq0m"],
  [/country/, "/m/01lyv"],
  [/electr/, "/m/02lkt"],
  [/hip ?hop|rap|urban/, "/m/0glt670"],
  [/indie|independ/, "/m/05rwpb"],
  [/jazz/, "/m/03_d0"],
  [/asia|k-?pop|j-?pop/, "/m/028sqc"],
  [/latin/, "/m/0g293"],
  [/^pop/, "/m/064t9"],
  [/reggae/, "/m/06cqb"],
  [/r ?& ?b|rhythm|ritmo y blues/, "/m/06j6l"],
  [/rock|metal|punk/, "/m/06by7"],
  [/soul|funk/, "/m/0gywn"],
];
const fold = (s) => normQ(s).normalize("NFD").replace(/[̀-ͯ]/g, "");
export const topicOf = (genre) => {
  const g = fold(genre);
  return (g && GENRE_TOPICS.find(([re]) => re.test(g))?.[1]) || "";
};

/**
 * Normaliza lo que se busca: { q, artist, genre, max }. Devuelve { text, topic, max, key } o null si
 * falta todo. `text` es lo que va a YouTube (el género va como texto solo si no tiene tema propio) y
 * `key` una clave estable para la caché.
 */
export function buildQuery({ q = "", artist = "", genre = "", max } = {}) {
  const parts = { q: normQ(q), artist: normQ(artist), genre: normQ(genre) };
  const topic = topicOf(parts.genre);
  const text = [parts.q, parts.artist, topic ? "" : parts.genre].filter(Boolean).join(" ").slice(0, 100);
  if (text.length < 2 && !topic) return null;
  const n = Math.min(MAX_RESULTS, Math.max(1, Math.round(+max) || 15));
  const key = new URLSearchParams({ q: parts.q, artist: parts.artist, genre: parts.genre, n: String(n) });
  return { text, topic, max: n, key: key.toString() };
}

export function searchUrl({ text, topic, max }, key) {
  const p = new URLSearchParams({
    part: "id",
    type: "video",
    videoCategoryId: "10", // música
    videoEmbeddable: "true", // solo videos que se pueden reproducir dentro de la app
    safeSearch: "moderate",
    maxResults: String(max),
    key,
  });
  if (text) p.set("q", text);
  if (topic) p.set("topicId", topic);
  return API + "search?" + p;
}

export const videosUrl = (ids, key) =>
  API +
  "videos?" +
  new URLSearchParams({
    part: "snippet,contentDetails",
    id: ids.join(","),
    fields:
      "items(id,snippet(title,channelTitle,description,publishedAt,thumbnails,liveBroadcastContent),contentDetails(duration))",
    key,
  });

// «PT3M25S» → 205 segundos
export const isoSeconds = (s) => {
  const m = /^P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(String(s || ""));
  return m ? ((+m[1] || 0) * 24 + (+m[2] || 0)) * 3600 + (+m[3] || 0) * 60 + (+m[4] || 0) : 0;
};

/**
 * Descripción automática de los videos que entregan los sellos («Provided to YouTube by …»): trae la
 * canción y sus artistas («Canción · Artista · Artista»), el disco, «℗ 1994 Sello» y «Released on:
 * 1994-05-10». Devuelve { title, artists, album, year } o null si la descripción no es de ese tipo.
 */
export function parseTopicDescription(desc) {
  const lines = String(desc || "")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (!/^provided to youtube by /i.test(lines[0] || "")) return null;
  const head = (lines[1] || "").split(" · ").map((x) => x.trim());
  const rel = lines.map((l) => /^released on:\s*(\d{4})-\d{2}-\d{2}/i.exec(l)).find(Boolean);
  const ph = lines.map((l) => /^℗\s*(\d{4})\b/.exec(l)).find(Boolean);
  const album = lines[2] && !/^(℗|©|released on:)/i.test(lines[2]) ? lines[2] : "";
  return {
    title: head[0] || "",
    artists: head.slice(1).filter(Boolean),
    album,
    year: +(rel?.[1] || ph?.[1] || 0),
  };
}

// «(Official Video)», «[Official Music Video]», «(Lyric Video)», «(Video Oficial)», «(Audio)»…
const NOISE =
  /\s*[([](?:official|oficial|video|vídeo|lyric|letra|audio|visualizer|hd|4k|remaster(?:ed)?)[^)\]]*[)\]]/gi;
const thumb = (t = {}) => (t.maxres || t.standard || t.high || t.medium || t.default || {}).url || "";

/** Un video de videos.list → canción { id, title, artist, album, year, yearApprox, cover, duration, official, url }. */
export function toSong(v) {
  const sn = v.snippet || {},
    meta = parseTopicDescription(sn.description),
    channel = unhtml(sn.channelTitle)
      .replace(/ - Topic$/i, "")
      .replace(/VEVO$/i, "")
      .trim();
  let title = unhtml(sn.title),
    artist = channel;
  if (meta && meta.title) {
    title = meta.title;
    if (meta.artists.length) artist = meta.artists.join(", ");
  } else {
    // «Artista - Canción (Official Video)»
    const m = /^(.+?)\s+[-–—]\s+(.+)$/.exec(title);
    if (m) {
      artist = m[1].trim();
      title = m[2];
    }
    title = title.replace(NOISE, "").trim() || unhtml(sn.title);
  }
  const relYear = meta?.year || 0;
  return {
    id: v.id,
    title,
    artist,
    album: meta?.album || "",
    // año de lanzamiento si el sello lo informa; si no, el de subida del video (aproximado)
    year: relYear || +(sn.publishedAt || "").slice(0, 4) || 0,
    yearApprox: !relYear,
    cover: thumb(sn.thumbnails),
    duration: isoSeconds(v.contentDetails?.duration),
    official: isOfficial(sn),
    url: "https://music.youtube.com/watch?v=" + v.id,
  };
}

export class YoutubeMusicError extends Error {
  constructor(status, message, cache) {
    super(message);
    this.status = status;
    this.cache = cache;
  }
}

/**
 * Crea el servicio. `key` es YOUTUBE_API_KEY; `fetch` se puede reemplazar en las pruebas.
 * searchSongs({ q, artist, genre, max }) → [canción], primero las oficiales del artista o su sello.
 * Lanza YoutubeMusicError (status, message, cache) si falta la clave, la búsqueda o YouTube la rechaza.
 */
export function createYoutubeMusicService({ key, fetch: f = globalThis.fetch, timeout = 8000 } = {}) {
  const get = async (url) => {
    const r = await f(url, { signal: AbortSignal.timeout(timeout) });
    const body = await r.json().catch(() => null);
    if (!r.ok) {
      console.error("youtube-music", r.status, ytReasons(body).join(",") || "sin motivo");
      const e = ytFailure(r.status, body);
      throw new YoutubeMusicError(e.status, e.error, e.cache);
    }
    return body || {};
  };
  return {
    async searchSongs(opts) {
      const query = opts && opts.text !== undefined ? opts : buildQuery(opts);
      if (!query)
        throw new YoutubeMusicError(400, "Escribe una canción, un artista o un género.", "public, max-age=86400");
      if (!key) throw new YoutubeMusicError(503, "La búsqueda en YouTube no está activa.", "no-store");
      const found = await get(searchUrl(query, key));
      const ids = [...new Set((found.items || []).map((it) => it.id?.videoId))].filter((id) =>
        /^[\w-]{11}$/.test(id || ""),
      );
      if (!ids.length) return [];
      const det = await get(videosUrl(ids, key));
      const byId = new Map((det.items || []).map((v) => [v.id, v]));
      const songs = ids
        .map((id) => byId.get(id))
        .filter((v) => v && v.snippet && v.snippet.liveBroadcastContent !== "live")
        .map(toSong);
      return [...songs.filter((s) => s.official), ...songs.filter((s) => !s.official)];
    },
  };
}
