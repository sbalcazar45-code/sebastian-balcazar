// Recibe los avisos de Polar (pagos y suscripciones) y actualiza la membresía GLOBMUSIC Plus en Supabase.
import {
  env,
  json,
  verifyWebhook,
  memberFromSubscription,
  eventSeen,
  recordEvent,
  upsertMember,
} from "../lib/billing.mjs";
import { upsertArtistSub } from "../lib/artists-db.mjs";

// ¿La suscripción es la membresía de artista? Por el producto, o por el plan guardado al pagar.
const isArtistSub = (sub) =>
  (!!env("POLAR_ARTIST_PRODUCT_ID") && (sub.product_id || sub.product?.id) === env("POLAR_ARTIST_PRODUCT_ID")) ||
  sub.metadata?.plan === "artista";

export async function POST(request) {
  const body = await request.text();
  const check = verifyWebhook({
    id: request.headers.get("webhook-id"),
    timestamp: request.headers.get("webhook-timestamp"),
    signature: request.headers.get("webhook-signature"),
    body,
    secret: env("POLAR_WEBHOOK_SECRET"),
  });
  if (!check.ok) return json(401, { error: "Aviso rechazado: " + check.why });

  let evt;
  try {
    evt = JSON.parse(body);
  } catch {
    return json(400, { error: "Cuerpo no es JSON" });
  }
  const type = evt.type || "desconocido";

  const id = request.headers.get("webhook-id");
  try {
    if (await eventSeen(id)) return json(200, { ok: true, repetido: true });
    let aviso = null;
    if (type.startsWith("subscription.")) {
      const m = memberFromSubscription(evt.data || {}, type);
      if (!m.user_id) aviso = "Suscripción sin usuario de GLOBMUSIC asociado";
      else if (!(await (isArtistSub(evt.data || {}) ? upsertArtistSub(m) : upsertMember(m))))
        aviso = "Aviso más antiguo que el estado guardado: no cambia la membresía";
    }
    // Se registra al final: si algo de arriba falla, Polar reintenta y el aviso se procesa de nuevo.
    // Repetir el procesamiento es seguro porque upsert_member es idempotente.
    await recordEvent(id, type, evt);
    return json(200, aviso ? { ok: true, aviso } : { ok: true });
  } catch (e) {
    // 500 hace que Polar reintente el aviso más tarde.
    console.error("polar-webhook", e);
    return json(500, { error: "No se pudo guardar el aviso" });
  }
}
