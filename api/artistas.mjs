// Lista pública de artistas de GLOBMUSIC (perfiles aprobados) para el globo, el panel de nuevos
// artistas y las páginas de cada artista. La caché de Cloudflare la guarda 5 minutos.
import { json, supabaseConfigured } from "../lib/billing.mjs";
import { listApproved } from "../lib/artists-db.mjs";
import { publicArtist } from "../src/lib/artists.js";

export async function GET() {
  if (!supabaseConfigured())
    return new Response(JSON.stringify({ v: 1, artists: [] }), {
      headers: {
        "content-type": "application/json; charset=utf-8",
        "cache-control": "public, max-age=60, s-maxage=300",
      },
    });
  let rows;
  try {
    rows = await listApproved();
  } catch (e) {
    console.error("artistas", e);
    return json(502, { error: "No pudimos cargar los artistas." });
  }
  return new Response(JSON.stringify({ v: 1, artists: rows.map(publicArtist) }), {
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "public, max-age=60, s-maxage=300" },
  });
}
