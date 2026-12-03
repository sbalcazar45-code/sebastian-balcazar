// Reproductor: el reproductor oficial de YouTube, dentro de la app. Cola de la lista o viaje por el
// mundo (una canción por país, unida a la anterior por su estilo).
//
// No se carga al abrir: el script de YouTube se descarga recién con el primer play (playAt),
// como dice la política de privacidad. Antes de tocar play, Google no recibe nada.
import { CITIES } from "../data/places.js";
import { GEN } from "../data/genres.js";
import { store, fmtN, ytId } from "../lib/util.js";
import { $, state, countryOf } from "./core.js";
import { PLAY, PAUSE } from "./markup.js";
import { DATA, SUBIDX, links, byId } from "./library.js";
import { filtered } from "./filters.js";
import { lastShown, markList } from "./list.js";
import { size, paintPins, flyTo, zoom } from "./globe.js";
import { stopAll } from "./modes.js";

const BAD = new Set(store.get("gm-bad", [])); // videos que fallaron o se reportaron en este navegador
const rawVid = (d) =>
  d.ch ? "ch:" + d.ch : d.pl ? "pl:" + d.pl : ytId(links[d.id] || "") || d.yt || ytId(d.url || "") || null;
export const vid = (d) => {
  const v = rawVid(d);
  return v && !BAD.has(v) ? v : null;
};
export const ytUrl = (d) => {
  const v = rawVid(d) || "";
  return v.startsWith("ch:")
    ? "https://www.youtube.com/channel/" + v.slice(3)
    : v.startsWith("pl:")
      ? "https://www.youtube.com/playlist?list=" + v.slice(3)
      : "https://www.youtube.com/watch?v=" + v;
};
export const repUrl = (d) =>
  `reclamos.html?link=${encodeURIComponent(ytUrl(d))}&obra=${encodeURIComponent((d.song || d.obra) + ", " + d.art)}`;
const plOf = (v) => (v.startsWith("ch:") ? "UU" + v.slice(5) : v.startsWith("pl:") ? v.slice(3) : null);

// Lo que suena: se reasigna solo aquí; el globo, la lista y la ficha lo leen.
export let nowId = "",
  nowCity = "",
  connTo = [], // conexiones de lo que suena con otros países (líneas del globo)
  queue = [],
  qi = 0,
  mode = "lista"; // "lista" o "viaje"
let ytP = null,
  ytReadyP = null,
  ytIsReady = false,
  pend = null,
  pState = -1,
  errT = 0;

const loadYT = () =>
  ytReadyP ||
  (ytReadyP = new Promise((res) => {
    if (window.YT && YT.Player) return res();
    const prev = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      prev && prev();
      res();
    };
    const sc = document.createElement("script");
    sc.src = "https://www.youtube.com/iframe_api";
    sc.onerror = () => showErr("No se pudo cargar el reproductor de YouTube. Revisa tu conexión.");
    document.head.appendChild(sc);
  }));

export function drawPlayAll(shown) {
  const n = shown.filter(vid).length,
    b = $("playAll");
  if (!b) return;
  $("paTitle").textContent = state.focus
    ? `Escuchar ${CITIES[state.focus][0]}`
    : filtered()
      ? "Escuchar esta selección"
      : "Escuchar todo el mapa";
  $("paSub").textContent = n
    ? `${fmtN(n)} ${n === 1 ? "canción" : "canciones"}, una tras otra`
    : "No hay canciones para este cruce";
  b.disabled = !n;
}
export function playQueue(ids, start) {
  mode = "lista";
  queue = ids.filter((id) => {
    const d = byId(id);
    return d && vid(d);
  });
  if (!queue.length) return;
  qi = Math.max(0, queue.indexOf(start));
  playAt(qi, true);
}
// Permiso para cargar YouTube: se pide una vez, antes del primer play (en la UE, cargar un
// reproductor de terceros que guarda datos en el dispositivo requiere consentimiento previo).
const YT_OK = "gm-yt-ok";
let ytAsk = null;
function askYouTube() {
  if (store.get(YT_OK, 0)) return Promise.resolve(true);
  if (ytAsk) return ytAsk;
  ytAsk = new Promise((res) => {
    const dlg = $("ytok");
    const done = (ok) => {
      if (ok) store.set(YT_OK, Date.now());
      dlg.onclose = null;
      if (dlg.open) dlg.close();
      ytAsk = null;
      res(ok);
    };
    $("ytokYes").onclick = () => done(true);
    $("ytokNo").onclick = () => done(false);
    dlg.onclose = () => done(false);
    dlg.showModal();
    $("ytokYes").focus();
  });
  return ytAsk;
}
function playAt(i, fly) {
  if (!store.get(YT_OK, 0)) {
    askYouTube().then((ok) => ok && playAt(i, fly));
    return;
  }
  clearTimeout(errT);
  qi = (i + queue.length) % queue.length;
  const d = byId(queue[qi]);
  if (!d) return;
  const v = vid(d);
  const wasHidden = $("player").hidden;
  nowId = d.id;
  nowCity = d.city;
  connTo = connsOf(d, 10).map((x) => ({
    k: x.id,
    g: x.gen,
    a: [CITIES[d.city][3], CITIES[d.city][2]],
    b: [CITIES[x.city][3], CITIES[x.city][2]],
  }));
  $("player").hidden = false;
  if (wasHidden) size();
  $("playAll").hidden = true;
  document.body.classList.add("playing");
  $("pErr").hidden = true;
  drawPlayer();
  markList();
  paintPins();
  const c = CITIES[d.city];
  if (fly !== false) flyTo([c[3], c[2]], Math.max(zoom, 1.8));
  const load = (p, x) => {
    const l = plOf(x);
    if (l) p.loadPlaylist({ list: l, listType: "playlist", index: 0 });
    else p.loadVideoById(x);
  };
  const go = () => {
    if (ytP && ytIsReady) {
      load(ytP, v);
    } else if (ytP) {
      pend = v;
    } else {
      const l = plOf(v);
      ytP = new YT.Player("ytplayer", {
        width: "100%",
        height: "100%",
        host: "https://www.youtube-nocookie.com",
        ...(l ? {} : { videoId: v }),
        playerVars: {
          autoplay: 1,
          playsinline: 1,
          rel: 0,
          origin: location.origin,
          ...(l ? { listType: "playlist", list: l } : {}),
        },
        events: {
          onReady: (e) => {
            ytIsReady = true;
            if (pend) {
              load(e.target, pend);
              pend = null;
            } else e.target.playVideo();
          },
          onStateChange: onState,
          onError: onErr,
        },
      });
    }
  };
  if (window.YT && YT.Player) go();
  else loadYT().then(go);
}
const multi = () => queue.length > 1 || mode === "viaje";
function onState(e) {
  pState = e.data;
  const d = byId(nowId);
  if (e.data === 0) {
    if (multi()) advance();
    return;
  }
  if (e.data === 1 && d && (d.ch || d.pl) && multi() && ytP.getPlaylistIndex && ytP.getPlaylistIndex() > 0) {
    advance();
    return;
  }
  drawToggle();
}
function advance() {
  if (mode === "viaje" && qi >= queue.length - 1) {
    const n = journeyNext();
    if (n) queue.push(n.id);
  }
  if (queue.length) playAt(qi + 1);
}
// hasta lim fichas del mismo estilo en otros países (una por país), para conexiones y viaje
export function connsOf(d, lim) {
  const out = [],
    seen = new Set([countryOf(d)]);
  const take = (pool) => {
    if (!pool || !pool.length) return;
    const st = Math.floor(Math.random() * pool.length);
    for (let i = 0; i < pool.length && out.length < lim; i++) {
      const x = pool[(st + i) % pool.length],
        c = countryOf(x);
      if (!c || seen.has(c) || x.id === d.id || !vid(x)) continue;
      seen.add(c);
      out.push(x);
    }
  };
  if (d.sub && d.sub !== GEN[d.gen].n) take(SUBIDX.get(d.sub));
  if (out.length < lim) take(SUBIDX.get("#" + d.gen));
  return out;
}
function journeyNext() {
  const d = byId(queue[queue.length - 1]);
  if (!d) return null;
  const recent = new Set(
    queue.slice(-15).map((id) => {
      const x = byId(id);
      return x && countryOf(x);
    }),
  );
  let c = connsOf(d, 40).filter((x) => !recent.has(countryOf(x)));
  if (!c.length) c = connsOf(d, 40);
  if (!c.length)
    for (let i = 0; i < 80 && !c.length; i++) {
      const x = DATA[Math.floor(Math.random() * DATA.length)];
      if (vid(x) && countryOf(x) !== countryOf(d) && (state.gen < 0 || x.gen === state.gen)) c = [x];
    }
  return c[0] || null;
}
export function startJourney(id) {
  stopAll();
  const d = byId(id);
  if (!d || !vid(d)) return;
  mode = "viaje";
  queue = [id];
  qi = 0;
  playAt(0, true);
}
function onErr() {
  const d = byId(nowId);
  showErr(
    `Este video no se puede reproducir fuera de YouTube. <a href="${d ? ytUrl(d) : "#"}" target="_blank" rel="noopener">Ábrelo en YouTube</a>${multi() ? ". Pasamos a la siguiente." : "."}`,
  );
  if (d) {
    BAD.add(rawVid(d));
    store.set("gm-bad", [...BAD].slice(-3000));
  }
  if (multi()) errT = setTimeout(advance, 1800);
}
function showErr(h) {
  $("pErr").innerHTML = h;
  $("pErr").hidden = false;
}
function drawToggle() {
  const on = pState === 1 || pState === 3;
  $("pToggle").innerHTML = on ? PAUSE : PLAY;
  $("pToggle").setAttribute("aria-label", on ? "Pausar" : "Reproducir");
  document.body.classList.toggle("pnow", pState === 1);
}
function drawPlayer() {
  const d = byId(nowId);
  if (!d) return;
  const c = CITIES[d.city];
  $("pTitle").textContent = d.song || d.obra;
  $("pSub").textContent =
    `${d.ch ? "Canal oficial" : d.art}, ${c[0]}${d.year ? " " + d.year : ""}${d.pl ? ". Disco completo" : ""}`;
  $("pPos").textContent =
    mode === "viaje" ? `Parada ${qi + 1}` : queue.length > 1 ? `${fmtN(qi + 1)} de ${fmtN(queue.length)}` : "";
  const prev = mode === "viaje" && qi > 0 && byId(queue[qi - 1]);
  if (prev) {
    const via = prev.sub === d.sub && d.sub !== GEN[d.gen].n ? d.sub : GEN[d.gen].n;
    $("pConn").textContent = `Viaje: de ${countryOf(prev)} a ${countryOf(d)}, unidas por ${via}`;
    $("pConn").hidden = false;
  } else if (connTo.length) {
    $("pConn").textContent = `${d.sub} también suena en ${connTo
      .slice(0, 3)
      .map((x) => countryOf(byId(x.k)))
      .join(", ")}${connTo.length > 3 ? " y más" : ""}. Las líneas del globo muestran esas conexiones.`;
    $("pConn").hidden = false;
  } else $("pConn").hidden = true;
  $("pTrip").setAttribute("aria-pressed", mode === "viaje");
  $("pYt").href = ytUrl(d);
  drawToggle();
}

export function initPlayer() {
  $("pToggle").onclick = () => {
    if (!ytP || !ytIsReady) return;
    if (pState === 1) ytP.pauseVideo();
    else ytP.playVideo();
  };
  $("pNext").onclick = advance;
  $("pRep").onclick = () => {
    const d = byId(nowId);
    if (!d) return;
    window.open(repUrl(d), "_blank", "noopener");
    BAD.add(rawVid(d));
    store.set("gm-bad", [...BAD].slice(-3000));
    showErr(
      "Ocultamos este video en este navegador y abrimos el formulario de reclamo en otra pestaña." +
        (multi() ? " Pasamos a la siguiente." : ""),
    );
    if (multi()) {
      clearTimeout(errT);
      errT = setTimeout(advance, 1500);
    } else if (ytP && ytIsReady) ytP.stopVideo();
    markList();
  };
  $("pTrip").onclick = () => {
    if (mode === "viaje") {
      mode = "lista";
      drawPlayer();
      paintPins();
      return;
    }
    mode = "viaje";
    queue = [nowId];
    qi = 0;
    drawPlayer();
    paintPins();
  };
  $("tripBtn").onclick = () =>
    startJourney(nowId || lastShown[Math.floor(Math.random() * Math.min(lastShown.length, 30))]);
  $("pPrev").onclick = () => {
    if (ytP && ytIsReady && ytP.getCurrentTime && ytP.getCurrentTime() > 5) {
      ytP.seekTo(0, true);
      return;
    }
    playAt(qi - 1);
  };
  $("pClose").onclick = () => {
    clearTimeout(errT);
    if (ytP && ytIsReady) ytP.stopVideo();
    $("player").hidden = true;
    $("playAll").hidden = false;
    document.body.classList.remove("playing", "pnow");
    nowId = "";
    nowCity = "";
    connTo = [];
    mode = "lista";
    size();
    markList();
    paintPins();
  };
  $("playAll").onclick = () => {
    stopAll();
    playQueue(lastShown, lastShown[0]);
  };
}
