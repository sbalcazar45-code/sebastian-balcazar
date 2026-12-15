// Reproductor: el reproductor oficial de YouTube dentro de la app (antes en src/main.js): cola,
// vista previa de 30 s, permiso para cargar YouTube, carátulas y la barra del reproductor.
// setupPlayer(app) lo arma y devuelve lo que usa el resto de la app; `app` (src/app/ctx.js) da
// acceso, siempre al día, al estado y las funciones que siguen en main.js.
import { GEN } from "../data/genres.js";
import { CITIES } from "../data/places.js";
import { hifiLinks } from "../lib/hifi.js";
import { esc, fmtN, store, ytId } from "../lib/util.js";
import { previewWindow } from "../lib/youtubeMusicService.js";

import { OFFLINE_MSG, isOffline, notify } from "./offline.js";
const $ = (id) => document.getElementById(id);

export function setupPlayer(app) {
  /* reproductor: el reproductor oficial de YouTube, dentro de la app */
  const PLAY = `<svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true"><path d="M6 4l10 6-10 6z" fill="#fff"/></svg>`;
  const PAUSE = `<svg width="22" height="22" viewBox="0 0 20 20" aria-hidden="true"><path d="M6 4h3v12H6zM11 4h3v12h-3z" fill="#fff"/></svg>`;
  const EQ = `<span class="eq" aria-hidden="true"><i></i><i></i><i></i><i></i></span>`;
  const BAD = new Set(store.get("gm-bad", []));
  const rawVid = (d) =>
    d.ch ? "ch:" + d.ch : d.pl ? "pl:" + d.pl : ytId(app.links[d.id] || "") || d.yt || ytId(d.url || "") || null;
  const vid = (d) => {
    const v = rawVid(d);
    return v && !BAD.has(v) ? v : null;
  };
  const ytUrl = (d) => {
    const v = rawVid(d) || "";
    return v.startsWith("ch:")
      ? "https://www.youtube.com/channel/" + v.slice(3)
      : v.startsWith("pl:")
        ? "https://www.youtube.com/playlist?list=" + v.slice(3)
        : "https://www.youtube.com/watch?v=" + v;
  };
  const plOf = (v) => (v.startsWith("ch:") ? "UU" + v.slice(5) : v.startsWith("pl:") ? v.slice(3) : null);
  let ytP = null,
    ytReadyP = null,
    ytIsReady = false,
    pend = null,
    queue = [],
    qi = 0,
    pState = -1,
    errT = 0,
    mode = "lista";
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
      sc.onerror = () => {
        // se puede volver a intentar cuando vuelva la conexión
        ytReadyP = null;
        sc.remove();
        showErr("No se pudo cargar el reproductor de YouTube. Revisa tu conexión.");
      };
      document.head.appendChild(sc);
    }));
  // No se carga al abrir: el script de YouTube se descarga recién con el primer play (playAt),
  // como dice la política de privacidad. Antes de tocar play, Google no recibe nada.
  // LIVE: canciones encontradas en YouTube Music con /api/musica; no están en el mapa, solo en el reproductor
  const LIVE = new Map();
  const byId = (id) => app.IDX.get(id) || LIVE.get(id);
  function drawPlayAll(shown) {
    const n = shown.filter(vid).length,
      b = $("playAll");
    if (!b) return;
    $("paTitle").textContent = app.state.focus
      ? `Escuchar ${CITIES[app.state.focus][0]}`
      : app.filtered()
        ? "Escuchar esta selección"
        : "Escuchar todo el mapa";
    $("paSub").textContent = n
      ? `${fmtN(n)} ${n === 1 ? "canción" : "canciones"}, una tras otra`
      : "No hay canciones para este cruce";
    b.disabled = !n;
  }
  // Vista previa: 30 s de una canción encontrada en YouTube Music, cerca del coro (previewWindow)
  let pvNext = null,
    curWin = null;
  function playPreview(id) {
    const d = byId(id);
    if (!d || !vid(d)) return;
    mode = "lista";
    queue = [id];
    qi = 0;
    pvNext = { id, ...previewWindow(d.dur) };
    playAt(0, false);
  }
  function playQueue(ids, start) {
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
        if (ok) {
          store.set(YT_OK, Date.now());
          app.showCovers();
        }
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
    // sin conexión YouTube no puede sonar: se dice claro en vez de quedarse esperando
    if (isOffline()) {
      notify(OFFLINE_MSG);
      return;
    }
    if (!store.get(YT_OK, 0)) {
      askYouTube().then((ok) => ok && playAt(i, fly));
      return;
    }
    clearTimeout(errT);
    qi = (i + queue.length) % queue.length;
    const d = byId(queue[qi]);
    if (!d) return;
    const v = vid(d);
    // vista previa de 30 s (playPreview): solo para esta canción y esta vez
    curWin = pvNext && pvNext.id === d.id ? pvNext : null;
    pvNext = null;
    const wasHidden = $("player").hidden;
    app.nowId = d.id;
    app.nowCity = d.city || "";
    app.connTo = (d.live ? [] : connsOf(d, 10)).map((x) => ({
      k: x.id,
      g: x.gen,
      a: [CITIES[d.city][3], CITIES[d.city][2]],
      b: [CITIES[x.city][3], CITIES[x.city][2]],
    }));
    $("player").hidden = false;
    if (wasHidden) app.size();
    $("playAll").hidden = true;
    document.body.classList.add("playing");
    $("pErr").hidden = true;
    drawPlayer();
    markList();
    app.paintPins();
    const c = CITIES[d.city];
    if (c && fly !== false) app.flyTo([c[3], c[2]], Math.max(app.zoom, 1.8));
    const load = (p, x) => {
      const l = plOf(x);
      if (l) p.loadPlaylist({ list: l, listType: "playlist", index: 0 });
      else if (curWin) p.loadVideoById({ videoId: x, startSeconds: curWin.start, endSeconds: curWin.end });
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
            ...(!l && curWin ? { start: curWin.start, end: curWin.end } : {}),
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
    const d = byId(app.nowId);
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
  function connsOf(d, lim) {
    const out = [],
      seen = new Set([app.countryOf(d)]);
    const take = (pool) => {
      if (!pool || !pool.length) return;
      const st = Math.floor(Math.random() * pool.length);
      for (let i = 0; i < pool.length && out.length < lim; i++) {
        const x = pool[(st + i) % pool.length],
          c = app.countryOf(x);
        if (!c || seen.has(c) || x.id === d.id || !vid(x)) continue;
        seen.add(c);
        out.push(x);
      }
    };
    if (d.sub && d.sub !== GEN[d.gen].n) take(app.SUBIDX.get(d.sub));
    if (out.length < lim) take(app.SUBIDX.get("#" + d.gen));
    return out;
  }
  function journeyNext() {
    const d = byId(queue[queue.length - 1]);
    if (!d) return null;
    const recent = new Set(
      queue.slice(-15).map((id) => {
        const x = byId(id);
        return x && app.countryOf(x);
      }),
    );
    let c = connsOf(d, 40).filter((x) => !recent.has(app.countryOf(x)));
    if (!c.length) c = connsOf(d, 40);
    if (!c.length)
      for (let i = 0; i < 80 && !c.length; i++) {
        const x = app.DATA[Math.floor(Math.random() * app.DATA.length)];
        if (vid(x) && app.countryOf(x) !== app.countryOf(d) && (app.state.gen < 0 || x.gen === app.state.gen)) c = [x];
      }
    return c[0] || null;
  }
  function startJourney(id) {
    app.stopAll();
    const d = byId(id);
    if (!d || !vid(d)) return;
    mode = "viaje";
    queue = [id];
    qi = 0;
    playAt(0, true);
  }
  function onErr() {
    const d = byId(app.nowId);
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
  // dónde escuchar la ficha sin pérdida (src/lib/hifi.js): el audio de YouTube viene comprimido
  function openHifi(d) {
    if (!d) return;
    const title = d.ch ? "" : d.song || d.obra;
    $("hifiFor").textContent = title ? `${title}, de ${d.art}` : d.art;
    $("hifiList").innerHTML = hifiLinks({ art: d.art, title })
      .map(
        (x) =>
          `<a class="flex min-h-14 items-center justify-between gap-3 rounded-md border border-edge bg-deep px-4 py-2.5 text-ink no-underline hover:border-neon" href="${esc(x.u)}" target="_blank" rel="noopener noreferrer"><span><b class="block text-base">${esc(x.n)}</b><span class="block text-[13px] text-dim">${esc(x.q)}</span></span><span class="text-sm font-bold text-neon-ink" aria-hidden="true">Buscar ↗</span></a>`,
      )
      .join("");
    $("hifi").showModal();
  }
  $("pHifi").onclick = () => openHifi(byId(app.nowId));
  function drawPlayer() {
    const d = byId(app.nowId);
    if (!d) return;
    const c = CITIES[d.city];
    $("pTitle").textContent = d.song || d.obra;
    $("pSub").textContent = d.live
      ? `${d.art}${d.al ? ", " + d.al : ""}. ${curWin ? "Vista previa de 30 s" : "Encontrada en YouTube Music, fuera del mapa"}`
      : `${d.ch ? "Canal oficial" : d.art}, ${c[0]}${d.year ? " " + d.year : ""}${d.pl ? ". Disco completo" : ""}`;
    $("pPos").textContent =
      mode === "viaje" ? `Parada ${qi + 1}` : queue.length > 1 ? `${fmtN(qi + 1)} de ${fmtN(queue.length)}` : "";
    const prev = mode === "viaje" && qi > 0 && byId(queue[qi - 1]);
    if (prev) {
      const via = prev.sub === d.sub && d.sub !== GEN[d.gen].n ? d.sub : GEN[d.gen].n;
      $("pConn").textContent = `Viaje: de ${app.countryOf(prev)} a ${app.countryOf(d)}, unidas por ${via}`;
      $("pConn").hidden = false;
    } else if (app.connTo.length) {
      $("pConn").textContent = `${d.sub} también suena en ${app.connTo
        .slice(0, 3)
        .map((x) => app.countryOf(byId(x.k)))
        .join(", ")}${app.connTo.length > 3 ? " y más" : ""}. Las líneas del globo muestran esas conexiones.`;
      $("pConn").hidden = false;
    } else $("pConn").hidden = true;
    $("pTrip").setAttribute("aria-pressed", mode === "viaje");
    // el viaje necesita el lugar de la canción: las encontradas en YouTube no lo tienen
    $("pTrip").hidden = !!d.live;
    $("pYt").href = ytUrl(d);
    drawToggle();
  }
  function markList() {
    document.querySelectorAll("#list .trk").forEach((r) => {
      const on = r.dataset.id === app.nowId;
      r.classList.toggle("on", on);
      const b = r.querySelector(".ip");
      if (b) b.innerHTML = on ? EQ : PLAY;
      const t = r.querySelector(".it");
      if (t) {
        const tag = t.querySelector(".nowtag");
        if (on && !tag) t.insertAdjacentHTML("beforeend", app.NOWTAG);
        if (!on && tag) tag.remove();
      }
    });
    document.querySelectorAll("#learn .lv").forEach((r) => r.setAttribute("aria-current", r.dataset.id === app.nowId));
    const cp = $("cardPlay");
    if (cp && app.state.open) cp.textContent = app.state.open === app.nowId ? "Sonando ahora" : "Escuchar aquí";
  }
  $("pToggle").onclick = () => {
    if (!ytP || !ytIsReady) return;
    if (pState === 1) ytP.pauseVideo();
    else ytP.playVideo();
  };
  $("pNext").onclick = advance;
  const repUrl = (d) =>
    `reclamos.html?link=${encodeURIComponent(ytUrl(d))}&obra=${encodeURIComponent((d.song || d.obra) + ", " + d.art)}`;
  $("pRep").onclick = () => {
    const d = byId(app.nowId);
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
      app.paintPins();
      return;
    }
    mode = "viaje";
    queue = [app.nowId];
    qi = 0;
    drawPlayer();
    app.paintPins();
  };
  $("tripBtn").onclick = () =>
    startJourney(app.nowId || app.lastShown[Math.floor(Math.random() * Math.min(app.lastShown.length, 30))]);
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
    app.nowId = "";
    app.nowCity = "";
    app.connTo = [];
    mode = "lista";
    app.size();
    markList();
    app.paintPins();
  };
  $("playAll").onclick = () => {
    app.stopAll();
    playQueue(app.lastShown, app.lastShown[0]);
  };

  return {
    // estado del reproductor que lee el globo (línea del viaje guiado): siempre el actual
    get mode() {
      return mode;
    },
    get qi() {
      return qi;
    },
    get queue() {
      return queue;
    },
    BAD,
    EQ,
    LIVE,
    PLAY,
    YT_OK,
    askYouTube,
    byId,
    connsOf,
    drawPlayAll,
    markList,
    openHifi,
    playPreview,
    playQueue,
    repUrl,
    startJourney,
    vid,
    ytUrl,
  };
}
