// Sesión del panel de artistas (Supabase Auth con enlace al correo). El enlace vuelve a
// artistas.html con la sesión en el fragmento (#access_token=…&refresh_token=…).
// El token de renovación (el que dura) se entrega de inmediato a /api/refresh, que lo guarda en una
// cookie HttpOnly que ningún script de la página puede leer. Aquí solo queda el token de acceso, en
// memoria (dura una hora; al recargar se pide otro con la cookie). En el almacenamiento local queda
// solo una marca de que hay sesión, sin tokens.
const FLAG = "gm-artist-in";
const OLD = "gm-artist-session"; // versión anterior: tokens en el almacenamiento local

let mem = null; // { access_token, expires_at }
let inflight = null; // renovación en curso: se comparte, porque cada una rota el token

const ls = (fn) => {
  try {
    return fn(localStorage);
  } catch {
    return null;
  }
};
const setFlag = (on) => ls((s) => (on ? s.setItem(FLAG, "1") : s.removeItem(FLAG)));
const oldRefresh = () =>
  ls((s) => {
    const o = JSON.parse(s.getItem(OLD) || "null");
    return (o && typeof o.refresh_token === "string" && o.refresh_token) || "";
  }) || "";
const forget = () => {
  mem = null;
  setFlag(false);
  ls((s) => s.removeItem(OLD));
};

// Pide un token de acceso a /api/refresh: con el token de renovación dado (entrada o migración) o,
// sin él, con la cookie. Devuelve el token, o null si la sesión ya no sirve.
function renew(refreshToken = "") {
  if (inflight && !refreshToken) return inflight;
  const p = (async () => {
    const r = await fetch("/api/refresh", {
      method: "POST",
      credentials: "same-origin",
      ...(refreshToken
        ? { headers: { "content-type": "application/json" }, body: JSON.stringify({ refresh_token: refreshToken }) }
        : {}),
    }).catch(() => null);
    if (!r) throw new Error("No hay conexión. Intenta de nuevo en unos minutos.");
    if (!r.ok) {
      forget();
      return null;
    }
    const n = await r.json();
    mem = { access_token: n.access_token, expires_at: Number(n.expires_at) || Date.now() / 1000 + 3600 };
    setFlag(true);
    ls((s) => s.removeItem(OLD));
    return mem.access_token;
  })();
  inflight = p;
  p.catch(() => null).finally(() => {
    if (inflight === p) inflight = null;
  });
  return p;
}

// Toma la sesión del fragmento de la URL (si viene del correo), la guarda en la cookie y borra el
// fragmento de la barra de direcciones. Devuelve el error del enlace, si lo hubo.
export function takeFromHash(loc = location, hist = history) {
  const h = new URLSearchParams(loc.hash.replace(/^#/, ""));
  const err = h.get("error_description");
  const rt = h.get("refresh_token");
  if (h.get("access_token") && rt) {
    setFlag(true);
    renew(rt).catch(() => {});
  }
  if (loc.hash) hist.replaceState(null, "", loc.pathname + loc.search);
  return err ? err.replace(/\+/g, " ") : "";
}

// Si parece haber sesión (para mostrar el panel o el ingreso); token() lo confirma con el servidor
export const signedIn = () => !!mem || ls((s) => s.getItem(FLAG) === "1") || !!oldRefresh();

// Cierra la sesión aquí y en el servidor (revoca el token y borra la cookie)
export async function logout() {
  const t = mem && mem.access_token;
  forget();
  await fetch("/api/refresh", {
    method: "DELETE",
    credentials: "same-origin",
    headers: t ? { authorization: "Bearer " + t } : {},
  }).catch(() => null);
}

// Token vigente, renovándolo si le queda menos de un minuto; null si no hay sesión
export async function token() {
  // si ya hay una renovación en curso, se usa su resultado (cada renovación rota el token)
  if (inflight)
    try {
      return await inflight;
    } catch {
      // sin conexión: se intenta de nuevo
    }
  if (mem && mem.expires_at - 60 > Date.now() / 1000) return mem.access_token;
  return renew(oldRefresh());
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
    forget();
    throw Object.assign(new Error(j.error || "Tu sesión venció."), { auth: true });
  }
  if (!r.ok) throw Object.assign(new Error(j.error || "Algo falló. Intenta de nuevo."), { status: r.status, data: j });
  return j;
}
