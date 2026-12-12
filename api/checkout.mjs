// Crea el pago en Polar para la persona que tiene la sesión iniciada: GLOBMUSIC Plus o, con
// { plan: "artista" }, la membresía de artista (otro producto de Polar: POLAR_ARTIST_PRODUCT_ID).
import { env, json, billingEnabled, polarApi, userFromToken } from "../lib/billing.mjs";
import { readJson } from "../lib/http.mjs";

export async function POST(request) {
  if (!billingEnabled())
    return json(503, { error: "Durante la beta no hay cobros. Te avisaremos cuando se active GLOBMUSIC Plus." });

  const token = (request.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  const user = await userFromToken(token);
  if (!user) return json(401, { error: "Inicia sesión para suscribirte." });
  const artist = (await readJson(request, 1024))?.plan === "artista";
  const product = env(artist ? "POLAR_ARTIST_PRODUCT_ID" : "POLAR_PRODUCT_ID");
  if (!product) return json(503, { error: "Esta membresía todavía no está disponible." });

  const site = env("SITE_URL", new URL(request.url).origin);
  const r = await fetch(polarApi() + "/v1/checkouts/", {
    method: "POST",
    headers: { authorization: "Bearer " + env("POLAR_ACCESS_TOKEN"), "content-type": "application/json" },
    body: JSON.stringify({
      products: [product],
      customer_email: user.email,
      external_customer_id: user.id,
      success_url: artist
        ? site + "/artistas.html?pago=gracias&checkout_id={CHECKOUT_ID}"
        : site + "/?plus=gracias&checkout_id={CHECKOUT_ID}",
      metadata: { user_id: user.id, app: "globmusic", plan: artist ? "artista" : "plus" },
      locale: "es",
    }),
  });
  if (!r.ok) {
    console.error("checkout", r.status, await r.text());
    return json(502, { error: "No pudimos abrir el pago. Intenta de nuevo en unos minutos." });
  }
  const c = await r.json();
  return json(200, { url: c.url });
}
