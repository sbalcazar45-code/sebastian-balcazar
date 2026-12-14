/* Mapa de calles: al acercarse más de lo que da el globo, la vista pasa a un mapa real con calles,
   nombres y edificios en 3D (MapLibre con las teselas libres de OpenFreeMap, datos de OpenStreetMap).
   La librería y el mapa se descargan recién la primera vez que se entra: quien solo usa el globo no
   carga nada de esto ni se conecta a OpenFreeMap. Los lugares son los de la biblioteca (ciudades),
   nunca domicilios, y cada uno trae enlaces a Google Maps y Street View. */
import { esc, fmtN } from "../lib/util.js";
import { gmapsUrl, streetViewUrl } from "../lib/maps.js";

// «Liberty»: colores de un mapa real (parques, agua, calles) y edificios en 3D. El globo es siempre
// oscuro, pero aquí se busca que el lugar se reconozca como se ve de verdad.
const STYLE = "https://tiles.openfreemap.org/styles/liberty";
const MIN_Z = 2.5; // por debajo de esto se vuelve al globo (lo decide quien llama, con onZoom)

let libP = null;
const loadLib = () =>
  (libP ||= Promise.all([
    import("maplibre-gl"),
    import("maplibre-gl/dist/maplibre-gl-worker.mjs?url"),
    import("maplibre-gl/dist/maplibre-gl.css"),
  ]).then(([m, w]) => {
    const ml = m.default || m;
    ml.setWorkerUrl(w.default);
    return ml;
  }));

const svgIcon = (d) =>
  `<svg width="14" height="14" viewBox="0 0 20 20" aria-hidden="true"><path d="${d}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
const PIN = svgIcon("M10 18s6-5.5 6-10a6 6 0 1 0-12 0c0 4.5 6 10 6 10zM10 10a2 2 0 1 0 0-4 2 2 0 0 0 0 4z");
const EYE = svgIcon("M2 10s3-6 8-6 8 6 8 6-3 6-8 6-8-6-8-6zM10 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z");
const link = (href, ico, txt) =>
  href ? `<a class="st-link" href="${esc(href)}" target="_blank" rel="noopener">${ico}<span>${txt}</span></a>` : "";

/* host: el contenedor (oculto) sobre el globo.
   info(k): { name, country, lat, lng, approx } de un lugar de la biblioteca
   onPick(k): escuchar lo de ese lugar · onExit({ lng, lat, zoom }): volver al globo */
export function createStreet(host, { info, onPick, onExit }) {
  let map = null,
    ml = null,
    pts = { type: "FeatureCollection", features: [] },
    popup = null,
    opening = null;
  const isOpen = () => !host.hidden;

  host.innerHTML = `<div style="position:absolute;inset:0" data-map></div>
    <div class="st-bar">
      <button type="button" class="st-btn" data-act="back" aria-label="Volver al globo">${svgIcon("M12 4l-6 6 6 6")}<span>Globo</span></button>
      <button type="button" class="st-btn" data-act="3d" aria-pressed="false" aria-label="Ver los edificios en 3D">3D</button>
      <span class="st-here" data-here></span>
    </div>
    <p class="st-msg" data-msg hidden></p>`;
  const box = host.querySelector("[data-map]"),
    msg = host.querySelector("[data-msg]"),
    here = host.querySelector("[data-here]"),
    b3d = host.querySelector('[data-act="3d"]');
  const say = (t) => {
    msg.textContent = t || "";
    msg.hidden = !t;
  };

  // enlaces del punto central: Street View solo de cerca, donde ya se ven calles
  const drawHere = () => {
    if (!map) return;
    const c = map.getCenter(),
      z = map.getZoom();
    here.innerHTML =
      link(gmapsUrl({ lat: c.lat, lng: c.lng }), PIN, "Google Maps") +
      (z >= 12 ? link(streetViewUrl({ lat: c.lat, lng: c.lng }), EYE, "Street View") : "");
  };

  const addLayers = () => {
    // edificios con su altura real (OpenStreetMap), si el estilo no los trae ya
    if (!map.getStyle().layers.some((l) => l.type === "fill-extrusion") && map.getSource("openmaptiles"))
      map.addLayer(
        {
          id: "gm-3d",
          type: "fill-extrusion",
          source: "openmaptiles",
          "source-layer": "building",
          minzoom: 14,
          paint: {
            "fill-extrusion-color": "#d9d4cc",
            "fill-extrusion-height": ["coalesce", ["get", "render_height"], 6],
            "fill-extrusion-base": ["coalesce", ["get", "render_min_height"], 0],
            "fill-extrusion-opacity": 0.85,
          },
        },
        map.getStyle().layers.find((l) => l.type === "symbol")?.id,
      );
    map.addSource("gm-pts", { type: "geojson", data: pts });
    map.addLayer({
      id: "gm-pts",
      type: "circle",
      source: "gm-pts",
      paint: {
        "circle-color": ["get", "c"],
        "circle-radius": ["interpolate", ["linear"], ["zoom"], 3, ["get", "r"], 14, ["*", ["get", "r"], 1.8]],
        "circle-opacity": 0.9,
        "circle-stroke-color": "#ffffff",
        "circle-stroke-width": 2,
      },
    });
    map.addLayer({
      id: "gm-pts-n",
      type: "symbol",
      source: "gm-pts",
      layout: {
        "text-field": ["get", "name"],
        "text-font": ["Noto Sans Bold"],
        "text-size": 13,
        "text-offset": [0, 1.4],
        "text-anchor": "top",
        "text-optional": true,
      },
      paint: {
        "text-color": "#18181b",
        "text-halo-color": "#ffffff",
        "text-halo-width": 1.6,
      },
    });
  };

  const popHTML = (k) => {
    const p = info(k);
    if (!p) return "";
    const f = pts.features.find((x) => x.properties.k === k);
    const q = p.approx ? p.country : `${p.name}, ${p.country}`;
    return `<b class="st-pop-t">${esc(p.name)}</b><small class="st-pop-s">${esc(p.country)}${f ? ` · ${fmtN(f.properties.n)} canciones` : ""}</small>
      ${p.approx ? `<small class="st-pop-s">Ubicación aproximada: solo se conoce el país.</small>` : ""}
      <button type="button" class="st-play" data-pick="${esc(k)}">Escuchar lo de aquí</button>
      <div class="st-pop-l">${link(gmapsUrl({ q }), PIN, "Google Maps")}${p.approx ? "" : link(streetViewUrl(p), EYE, "Street View")}</div>`;
  };

  const build = async (center, zoom) => {
    ml = await loadLib();
    map = new ml.Map({
      container: box,
      style: STYLE,
      center,
      zoom,
      minZoom: 1,
      maxZoom: 19,
      maxPitch: 70,
      attributionControl: { compact: true },
      cooperativeGestures: false,
    });
    map.once("style.load", addLayers);
    map.on("moveend", drawHere);
    map.on("zoomend", () => {
      if (map.getZoom() < MIN_Z && isOpen()) exit();
    });
    map.on("pitchend", () => b3d.setAttribute("aria-pressed", String(map.getPitch() > 5)));
    map.on("error", (e) => {
      // sin conexión con OpenFreeMap el mapa queda vacío: se avisa una vez
      if (e?.error?.status || /fetch|network|load/i.test(String(e?.error?.message)))
        say("No se pudo cargar el mapa de calles. Revisa tu conexión.");
    });
    for (const id of ["gm-pts", "gm-pts-n"]) {
      map.on("click", id, (e) => {
        const k = e.features?.[0]?.properties?.k;
        if (!k) return;
        popup?.remove();
        popup = new ml.Popup({ closeButton: true, maxWidth: "290px", className: "st-pop" })
          .setLngLat(e.features[0].geometry.coordinates)
          .setHTML(popHTML(k))
          .addTo(map);
      });
      map.on("mouseenter", id, () => (map.getCanvas().style.cursor = "pointer"));
      map.on("mouseleave", id, () => (map.getCanvas().style.cursor = ""));
    }
  };

  host.addEventListener("click", (e) => {
    const b = e.target.closest("[data-act],[data-pick]");
    if (!b) return;
    if (b.dataset.pick) {
      popup?.remove();
      onPick(b.dataset.pick);
    } else if (b.dataset.act === "back") exit();
    else if (b.dataset.act === "3d" && map) {
      const on = map.getPitch() > 5;
      map.easeTo({
        pitch: on ? 0 : 60,
        bearing: on ? 0 : map.getBearing() || -20,
        zoom: on ? map.getZoom() : Math.max(map.getZoom(), 15.5),
        duration: 900,
      });
    }
  });
  host.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      exit();
      e.preventDefault(); // ya se usó: no cierra además otra vista
    }
  });

  function exit() {
    if (!isOpen()) return;
    const c = map ? map.getCenter() : { lng: 0, lat: 0 };
    const zoom = map ? map.getZoom() : 0;
    popup?.remove();
    host.hidden = true;
    document.body.classList.remove("street-on");
    onExit({ lng: c.lng, lat: c.lat, zoom });
  }

  // abre el mapa centrado en [lng, lat] con el zoom de un mapa web (0 = el mundo en 512 px)
  async function open(center, zoom, { pick } = {}) {
    say("");
    host.hidden = false;
    document.body.classList.add("street-on");
    try {
      if (!map) await (opening ||= build(center, zoom));
      else {
        map.resize();
        map.jumpTo({ center, zoom, pitch: 0, bearing: 0 });
      }
    } catch {
      say("Tu navegador no puede mostrar el mapa de calles (hace falta WebGL).");
      return;
    }
    drawHere();
    if (pick) {
      popup?.remove();
      popup = new ml.Popup({ closeButton: true, maxWidth: "290px", className: "st-pop" })
        .setLngLat(center)
        .setHTML(popHTML(pick))
        .addTo(map);
    }
    host.querySelector('[data-act="back"]').focus({ preventScroll: true });
  }

  // los lugares con música del filtro actual: [{ k, ll:[lng,lat], n, c }]
  function setPoints(list) {
    pts = {
      type: "FeatureCollection",
      features: list.map((p) => ({
        type: "Feature",
        geometry: { type: "Point", coordinates: p.ll },
        properties: {
          k: p.k,
          name: info(p.k)?.name || "",
          n: p.n,
          c: p.c,
          r: 5 + Math.min(9, Math.log2(p.n + 1) * 1.2),
        },
      })),
    };
    map?.getSource("gm-pts")?.setData(pts);
  }

  return {
    open,
    exit,
    setPoints,
    isOpen,
    zoomBy: (d) => map && (d > 0 ? map.zoomIn() : map.zoomOut()),
    resize: () => map?.resize(),
  };
}
