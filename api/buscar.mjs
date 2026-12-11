// Busca en YouTube lo que no está en la biblioteca (GET /api/buscar?q=texto).
// Necesita el secreto YOUTUBE_API_KEY (una clave de la API de datos de YouTube, ver README).
// La consulta la hace el servidor: Google recibe el texto buscado, no la dirección de quien busca.
// La caché de Cloudflare guarda cada respuesta un día (worker/index.mjs).
import { normQ, parseSearch, searchUrl, ytFailure, ytReasons } from "../lib/youtube.mjs";

const send = (status, body, cache) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": cache },
  });

export async function GET(request) {
  const raw = new URL(request.url).searchParams.get("q") || "";
  const q = normQ(raw);
  if (q.length < 2) return send(400, { error: "Escribe al menos dos letras." }, "public, max-age=86400");
  const key = process.env.YOUTUBE_API_KEY;
  if (!key) return send(503, { error: "La búsqueda en YouTube no está activa." }, "no-store");
  try {
    const r = await fetch(searchUrl(q, key), { signal: AbortSignal.timeout(8000) });
    if (!r.ok) {
      // cupo agotado, clave inválida o sin permiso, API apagada o YouTube caído: cada caso con su mensaje
      const body = await r.json().catch(() => null);
      console.error("buscar", r.status, ytReasons(body).join(",") || "sin motivo");
      const f = ytFailure(r.status, body);
      return send(f.status, { error: f.error }, f.cache);
    }
    return send(200, { q, items: parseSearch(await r.json()) }, "public, max-age=3600, s-maxage=86400");
  } catch (e) {
    console.error("buscar", e.message);
    return send(502, { error: "YouTube no respondió. Intenta de nuevo en unos minutos." }, "public, s-maxage=60");
  }
}
