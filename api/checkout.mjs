// Crea el pago de GLOBMUSIC Plus en Polar para la persona que tiene la sesión iniciada.
import { env, json, billingEnabled, polarApi, userFromToken } from "../lib/billing.mjs";

export async function POST(request) {
  if (!billingEnabled())
    return json(503, { error: "Durante la beta no hay cobros. Te avisaremos cuando se active GLOBMUSIC Plus." });

  const token = (request.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  const user = await userFromToken(token);
  if (!user) return json(401, { error: "Inicia sesión para suscribirte a GLOBMUSIC Plus." });

  const site = env("SITE_URL", new URL(request.url).origin);
  const r = await fetch(polarApi() + "/v1/checkouts/", {
    method: "POST",
    headers: { authorization: "Bearer " + env("POLAR_ACCESS_TOKEN"), "content-type": "application/json" },
    body: JSON.stringify({
      products: [env("POLAR_PRODUCT_ID")],
      customer_email: user.email,
      external_customer_id: user.id,
      success_url: site + "/?plus=gracias&checkout_id={CHECKOUT_ID}",
      metadata: { user_id: user.id, app: "globmusic" },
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
