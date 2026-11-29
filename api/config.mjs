// Configuración pública para la app: si el cobro está activo y los datos públicos de Supabase.
// Nunca devuelve claves secretas.
import { env, json, billingEnabled } from "../lib/billing.mjs";

export function GET() {
  return json(200, {
    billing: billingEnabled(),
    supabaseUrl: env("SUPABASE_URL") || null,
    supabaseAnonKey: env("SUPABASE_ANON_KEY") || null,
  });
}
