// Canciones de YouTube Music por nombre, artista o género (GET /api/musica?q=&artist=&genre=&n=).
// Responde { items: [{ id, title, artist, album, year, yearApprox, cover, duration, official, url }] }.
// La clave (YOUTUBE_API_KEY) queda en el servidor: el navegador nunca la ve y no hay problemas de CORS.
// La caché de Cloudflare guarda cada respuesta un día (worker/index.mjs).
import { buildQuery, createYoutubeMusicService, YoutubeMusicError } from "../lib/youtube-music.mjs";

const send = (status, body, cache) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": cache },
  });

export async function GET(request) {
  const p = new URL(request.url).searchParams;
  const query = buildQuery({ q: p.get("q"), artist: p.get("artist"), genre: p.get("genre"), max: p.get("n") });
  const svc = createYoutubeMusicService({ key: process.env.YOUTUBE_API_KEY });
  try {
    const items = await svc.searchSongs(query || {});
    return send(200, { items }, "public, max-age=3600, s-maxage=86400");
  } catch (e) {
    if (e instanceof YoutubeMusicError) return send(e.status, { error: e.message }, e.cache);
    console.error("musica", e.message);
    return send(502, { error: "YouTube no respondió. Intenta de nuevo en unos minutos." }, "public, s-maxage=60");
  }
}
