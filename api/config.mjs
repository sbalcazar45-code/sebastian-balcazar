// Configuración pública para la app: si el cobro está activo y los datos públicos de Supabase.
// Nunca devuelve claves secretas.
import { env, json, billingEnabled, publicKey } from "../lib/billing.mjs";

export function GET() {
  return json(200, {
    billing: billingEnabled(),
    supabaseUrl: env("SUPABASE_URL") || null,
    supabaseAnonKey: publicKey() || null,
  });
}
