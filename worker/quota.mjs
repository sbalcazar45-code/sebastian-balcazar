// Durable Object del cupo de YouTube: una sola instancia ("youtube") para todo el sitio, así el
// total del día es exacto aunque las visitas lleguen a distintos centros de datos. La lógica está en
// lib/quota.mjs. Responde a POST con { ip, units, budget, perIp } y devuelve lo que diga Quota.spend.
import { Quota } from "../lib/quota.mjs";

export class QuotaCounter {
  constructor(state) {
    this.quota = new Quota(state.storage);
  }

  async fetch(request) {
    const b = await request.json().catch(() => null);
    if (!b || !(b.units > 0)) return Response.json({ error: "Pedido inválido." }, { status: 400 });
    return Response.json(
      await this.quota.spend({
        ip: typeof b.ip === "string" ? b.ip.slice(0, 64) : "",
        units: +b.units,
        budget: +b.budget,
        perIp: +b.perIp,
      }),
    );
  }
}
