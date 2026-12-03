// Ficha detallada de una canción, disco o artista (GET /api/ficha?id=Q123).
// Datos de Wikidata y resumen de Wikipedia. La caché de Cloudflare guarda cada respuesta una semana (worker/index.mjs):
// Wikidata recibe una consulta por ficha y no una por cada visita.
import { QID, fetchFicha } from "../lib/ficha.mjs";

const send = (status, body, cache) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": cache },
  });

export async function GET(request) {
  const id = new URL(request.url).searchParams.get("id") || "";
  if (!QID.test(id)) return send(400, { error: "Ficha inválida." }, "public, max-age=86400");
  try {
    const f = await fetchFicha(id);
    return send(200, f, "public, max-age=3600, s-maxage=604800, stale-while-revalidate=2592000");
  } catch (e) {
    console.error("ficha", id, e.message);
    // un fallo de Wikidata se guarda poco tiempo, para reintentar pronto
    return send(502, { error: "Wikidata no respondió. Intenta de nuevo en unos minutos." }, "public, s-maxage=60");
  }
}
