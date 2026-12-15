// Sin conexión: registra el service worker (public/sw.js), que guarda la app y el último género
// para volver a abrirlos sin internet, y avisa cuando se corta o vuelve la conexión. La música
// suena desde YouTube: sin conexión no se puede escuchar, y el aviso lo dice.
const $ = (id) => document.getElementById(id);

export const OFFLINE_MSG =
  "Sin conexión: para escuchar hace falta internet. El mapa y las fichas que ya cargaste siguen aquí.";

let t = 0;
// Aviso arriba del globo (el mismo lugar que «Cargando la biblioteca mundial…»); sin ms queda fijo.
// Sin conexión, el aviso de conexión no lo tapa ningún otro.
export function notify(txt, ms) {
  if (isOffline() && txt !== OFFLINE_MSG) return;
  const pill = $("loadPill"),
    el = $("loadTxt");
  if (!pill || !el) return;
  clearTimeout(t);
  el.textContent = txt;
  pill.hidden = false;
  if (ms) t = setTimeout(() => (pill.hidden = true), ms);
}

export const isOffline = () => typeof navigator !== "undefined" && navigator.onLine === false;

export function setupOffline() {
  addEventListener("offline", () => notify(OFFLINE_MSG, 0));
  addEventListener("online", () => notify("Volvió la conexión.", 3000));
  if (isOffline()) notify(OFFLINE_MSG, 0);
  // solo en https (o en el equipo propio): el navegador no permite service workers en otro caso
  if (!("serviceWorker" in navigator) || !window.isSecureContext) return;
  addEventListener("load", () => {
    const first = !navigator.serviceWorker.controller;
    navigator.serviceWorker.register("/sw.js").catch(() => {});
    // primera visita: lo que ya se cargó no pasó por el service worker; se le pide que lo guarde
    if (first)
      navigator.serviceWorker.ready
        .then((reg) => {
          const urls = performance
            .getEntriesByType("resource")
            .map((r) => r.name)
            .filter((u) => u.startsWith(location.origin + "/assets/") || u.startsWith(location.origin + "/data/"));
          reg.active?.postMessage({ type: "warm", urls });
        })
        .catch(() => {});
  });
}
