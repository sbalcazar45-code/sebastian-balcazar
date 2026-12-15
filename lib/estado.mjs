// Estado de la configuración del panel de artistas (punto C2 del backlog), servido por el Worker en /api/estado.
// Vive en lib/ y no en api/: el plan Hobby de Vercel (vista previa) admite 12 funciones como máximo.
// Dice solo sí o no a cada paso, para comprobar desde el navegador que la activación quedó bien.
// Nunca devuelve claves, correos ni cantidades.
import { env, json, billingEnabled, publicKey, supabaseConfigured, sbFetch } from "./billing.mjs";

// una tabla existe y la clave secreta puede leerla (limit=0: no trae filas)
async function tableOk(name) {
  try {
    const r = await sbFetch(`/rest/v1/${name}?select=*&limit=0`);
    return r.ok;
  } catch {
    return false;
  }
}

export async function GET() {
  const supabase = supabaseConfigured() && !!publicKey();
  const tablas = supabase
    ? Object.fromEntries(
        await Promise.all(["artist_profiles", "artist_subs", "members"].map(async (t) => [t, await tableOk(t)])),
      )
    : {};
  const revisores = env("GM_ADMIN_EMAILS")
    .split(",")
    .some((e) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e.trim()));
  const s = {
    supabase,
    tablas: supabase && Object.values(tablas).every(Boolean),
    detalleTablas: tablas,
    revisores,
    youtube: !!env("YOUTUBE_API_KEY"),
    cobro: billingEnabled(),
  };
  // lo que este chequeo no puede ver desde el servidor: se revisa a mano en Supabase
  s.revisarAMano = ["Redirect URL de artistas.html", "SMTP propio para los correos"];
  s.listo = s.supabase && s.tablas && s.revisores;
  return json(200, s);
}
