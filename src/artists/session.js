// Sesión del panel de artistas (Supabase Auth con enlace al correo). El enlace vuelve a
// artistas.html con la sesión en el fragmento (#access_token=…); se guarda en este navegador
// y se renueva con /api/refresh antes de que venza.
const KEY = "gm-artist-session";

const read = () => {
  try {
    return JSON.parse(localStorage.getItem(KEY)) || null;
  } catch {
    return null;
  }
};
const write = (s) => {
  try {
    if (s) localStorage.setItem(KEY, JSON.stringify(s));
    else localStorage.removeItem(KEY);
  } catch {}
};

// Toma la sesión del fragmento de la URL (si viene del correo) y lo borra de la barra de direcciones
export function takeFromHash(loc = location, hist = history) {
  const h = new URLSearchParams(loc.hash.replace(/^#/, ""));
  const err = h.get("error_description");
  if (h.get("access_token")) {
    write({
      access_token: h.get("access_token"),
      refresh_token: h.get("refresh_token") || "",
      expires_at: Number(h.get("expires_at")) || Math.floor(Date.now() / 1000) + Number(h.get("expires_in") || 3600),
    });
  }
  if (loc.hash) hist.replaceState(null, "", loc.pathname + loc.search);
  return err ? err.replace(/\+/g, " ") : "";
}

export const signedIn = () => !!read();
export const logout = () => write(null);

// Token vigente, renovándolo si le queda menos de un minuto; null si no hay sesión
export async function token() {
  const s = read();
  if (!s) return null;
  if (s.expires_at - 60 > Date.now() / 1000) return s.access_token;
  const r = await fetch("/api/refresh", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ refresh_token: s.refresh_token }),
  }).catch(() => null);
  if (!r || !r.ok) {
    write(null);
    return null;
  }
  const n = await r.json();
  write(n);
  return n.access_token;
}

// fetch a la API con la sesión; lanza Error con el mensaje para la persona
export async function api(path, { method = "GET", body } = {}) {
  const t = await token();
  if (!t) throw Object.assign(new Error("Tu sesión venció. Vuelve a entrar con tu correo."), { auth: true });
  const r = await fetch(path, {
    method,
    headers: { authorization: "Bearer " + t, ...(body ? { "content-type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  }).catch(() => null);
  if (!r) throw new Error("No hay conexión. Intenta de nuevo en unos minutos.");
  const j = await r.json().catch(() => ({}));
  if (r.status === 401) {
    write(null);
    throw Object.assign(new Error(j.error || "Tu sesión venció."), { auth: true });
  }
  if (!r.ok) throw Object.assign(new Error(j.error || "Algo falló. Intenta de nuevo."), { status: r.status, data: j });
  return j;
}
