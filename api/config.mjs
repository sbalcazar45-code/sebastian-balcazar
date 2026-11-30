// Configuración pública para la app: si el cobro está activo y los datos públicos de Supabase.
// Nunca devuelve claves secretas.
import { json, billingEnabled, publicKey, supabaseUrl } from "../lib/billing.mjs";

export function GET() {
  return json(200, {
    billing: billingEnabled(),
    supabaseUrl: supabaseUrl() || null,
    supabaseAnonKey: publicKey() || null,
  });
}
