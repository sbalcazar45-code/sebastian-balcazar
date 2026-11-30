// Utilidades sin estado: almacenamiento local, escape de HTML, texto, formato y enlaces de YouTube.
export const OK_HOSTS =
  /^(www\.|m\.)?(youtube\.com|youtu\.be|music\.youtube\.com|[a-z0-9-]+\.bandcamp\.com|bandcamp\.com|soundcloud\.com|audius\.co|open\.spotify\.com)$/i;
export const store = {
  get(k, d) {
    try {
      const v = localStorage.getItem(k);
      return v ? JSON.parse(v) : d;
    } catch (e) {
      return d;
    }
  },
  set(k, v) {
    try {
      localStorage.setItem(k, JSON.stringify(v));
    } catch (e) {}
  },
};
export const esc = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
export const deacc = (s) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
export const norm = (s) =>
  deacc(String(s).toLowerCase())
    .replace(/[^a-z0-9ñ ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
export const normA = (s) =>
  String(s)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/&/g, " y ")
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/^(los|las|the) /, "")
    .trim();
export const ini = (n) => {
  const w = n.replace(/^(los|las|el|la|the)\s+/i, "").split(/\s+/);
  return ((w[0] || "")[0] + ((w[1] || "")[0] || "")).toUpperCase();
};
export const hash = (s) => {
  let x = 0;
  for (const c of s) x = (x * 31 + c.charCodeAt(0)) % 997;
  return x;
};
export const fmtN = (n) => n.toLocaleString("es-CL");
export const fmtK = (n) => (n < 1000 ? String(n) : (n / 1000).toFixed(n < 10000 ? 1 : 0).replace(".", ",") + "k");
export const fmtD = (t) => (t ? new Date(t).toLocaleDateString("es-CL") : "");
// Devuelve el ID de 11 caracteres de un enlace de YouTube, o null.
// Se valida el formato porque el ID termina dentro de atributos href y del reproductor:
// un enlace pegado con comillas u otros caracteres no debe poder inyectar HTML.
const YT_ID = /^[\w-]{11}$/;
export const ytId = (u) => {
  try {
    const x = new URL(u);
    let id = null;
    if (/(^|\.)youtu\.be$/.test(x.hostname)) id = x.pathname.slice(1).split("/")[0];
    else if (/(^|\.)youtube\.com$/.test(x.hostname)) {
      id = x.searchParams.get("v") || (x.pathname.match(/^\/(embed|shorts|live)\/([^/?#]+)/) || [])[2];
    }
    return id && YT_ID.test(id) ? id : null;
  } catch (e) {}
  return null;
};
