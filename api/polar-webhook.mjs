// Recibe los avisos de Polar (pagos y suscripciones) y actualiza la membresía GLOBMUSIC Plus en Supabase.
import { env, json, verifyWebhook, memberFromSubscription, recordEvent, upsertMember } from "../lib/billing.mjs";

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
  try { evt = JSON.parse(body); } catch { return json(400, { error: "Cuerpo no es JSON" }); }
  const type = evt.type || "desconocido";

  try {
    const isNew = await recordEvent(request.headers.get("webhook-id"), type, evt);
    if (!isNew) return json(200, { ok: true, repetido: true });
    if (type.startsWith("subscription.")) {
      const m = memberFromSubscription(evt.data || {}, type);
      if (!m.user_id) return json(200, { ok: true, aviso: "Suscripción sin usuario de GLOBMUSIC asociado" });
      await upsertMember(m);
    }
    return json(200, { ok: true });
  } catch (e) {
    // 500 hace que Polar reintente el aviso más tarde.
    console.error("polar-webhook", e);
    return json(500, { error: "No se pudo guardar el aviso" });
  }
}
