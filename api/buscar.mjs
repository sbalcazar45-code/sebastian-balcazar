// Busca en YouTube lo que no está en la biblioteca (GET /api/buscar?q=texto).
// Necesita el secreto YOUTUBE_API_KEY (una clave de la API de datos de YouTube, ver README).
// La consulta la hace el servidor: Google recibe el texto buscado, no la dirección de quien busca.
// La caché de Cloudflare guarda cada respuesta un día (worker/index.mjs).
import { normQ, parseSearch, searchUrl } from "../lib/youtube.mjs";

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
    if (r.status === 403) {
      // cupo diario agotado (o clave sin permiso): se guarda poco rato para no insistir
      console.error("buscar", r.status, (await r.text()).slice(0, 300));
      return send(503, { error: "Se agotaron las búsquedas en YouTube de hoy." }, "public, s-maxage=600");
    }
    if (!r.ok) throw new Error("HTTP " + r.status);
    return send(200, { q, items: parseSearch(await r.json()) }, "public, max-age=3600, s-maxage=86400");
  } catch (e) {
    console.error("buscar", e.message);
    return send(502, { error: "YouTube no respondió. Intenta de nuevo en unos minutos." }, "public, s-maxage=60");
  }
}
