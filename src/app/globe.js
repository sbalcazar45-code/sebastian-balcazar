// El globo: proyección, Tierra, cielo, etiquetas, pines, conexiones, zoom, calles y vuelo a un lugar.
import { GEN } from "../data/genres.js";
import { LABELS } from "../data/labels.js";
import { ACT_A3, CITIES, EN2ES, NUM2ES } from "../data/places.js";
import TOPO110 from "../data/topo110.json";
import { createEarth, sunView } from "../globe/earth.js";
import { createStreet } from "../globe/street.js";
import { mercZoom } from "../lib/maps.js";
import { sunPos } from "../lib/sun.js";
import { fmtK, fmtN, hash } from "../lib/util.js";
import * as d3 from "d3";
import * as topojson from "topojson-client";

const $ = (id) => document.getElementById(id);

export function setupGlobe(app) {
  /* globe */
  const cv = $("cv"),
    ctx = cv.getContext("2d"),
    svg = d3.select("#g");
  const proj = d3.geoOrthographic().clipAngle(90).rotate([70.67, 33.45]).precision(0.4);
  // la Tierra con imágenes de la NASA (WebGL); sin WebGL queda el globo dibujado de siempre
  const earth = createEarth($("earth"), () => paint());
  const pathC = d3.geoPath(proj, ctx),
    pathS = d3.geoPath(proj),
    grat = d3.geoGraticule10();
  const mk = (t) => {
    const f = topojson.feature(t, t.objects.countries).features;
    return {
      f,
      b: topojson.mesh(t, t.objects.countries, (a, b) => a !== b),
      c: topojson.mesh(t, t.objects.countries, (a, b) => a === b),
    };
  };
  const LO = mk(TOPO110);
  let HI = null;
  fetch("countries-50m.json")
    .then((r) => (r.ok ? r.json() : null))
    .then((t) => {
      if (t) {
        HI = mk(t);
        paint();
      }
    })
    .catch(() => {});
  // Colores del globo: carbón neutro, líneas blancas tenues y el acento ámbar para lo destacado
  // (los de la interfaz están en src/styles/theme.css). Sin halos ni degradados.
  const ACC = "245,158,11"; // el acento (--color-neon en oscuro), en rgb
  const GC = {
    aura: ["rgba(0,0,0,0)", "rgba(0,0,0,0)"], // sin halo alrededor de la esfera
    sea: ["#18181b", "#18181b", "#18181b"], // océano, plano
    grat: "rgba(255,255,255,.05)", // meridianos y paralelos
    land: ["#27272a", "#26262a", "#29292d", "#252529"], // países, en cuatro tonos
    landOn: "#3b2f1a", // países con música en el filtro actual (acento muy oscuro)
    border: "rgba(255,255,255,.14)", // fronteras
    coastGlow: "rgba(0,0,0,0)", // sin brillo en las costas…
    coast: "rgba(255,255,255,.32)", // …solo un trazo fino
    night: "0,0,0", // sombra de la noche (rgb)
    shine: ["rgba(0,0,0,0)", "rgba(0,0,0,0)", "rgba(0,0,0,0)"], // sin brillo ni borde oscuro
    label: { halo: "rgba(9,9,11,.9)", on: "#fafafa", off: "#a1a1aa" }, // nombres de países
    pin: { hot: `rgb(${ACC})`, base: "#09090b", num: "#09090b" }, // fondo del pin (sonando / normal) y cifra
    sky: ["#09090b", "#09090b"], // fondo del espacio, plano
  };
  let W = 0,
    H = 0,
    base = 1,
    zoom = 1.3,
    auto = false,
    moving = false,
    activeC = new Set(),
    settle = 0;
  const yOff = () => {
    const pl = document.getElementById("player");
    return pl && !pl.hidden && innerWidth > 900 ? Math.round(H * 0.17) : 0;
  };
  const size = () => {
    const el = $("globe"),
      dpr = Math.min(2, devicePixelRatio || 1);
    W = el.clientWidth;
    H = el.clientHeight;
    cv.width = W * dpr;
    cv.height = H * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    sky.width = W * dpr;
    sky.height = H * dpr;
    fx.width = W * dpr;
    fx.height = H * dpr;
    earth?.resize(W, H, dpr);
    buildSky();
    svg.attr("viewBox", `0 0 ${W} ${H}`);
    base = Math.min(W, H) * 0.43;
    proj.translate([W / 2, H / 2 - yOff()]).scale(base * zoom);
    paint();
  };
  function paintGlobe() {
    const [cx, cy] = proj.translate(),
      R = proj.scale(),
      L = moving && !HI ? LO : moving ? LO : HI || LO;
    ctx.clearRect(0, 0, W, H);
    if (earth?.ready) return paintEarth(cx, cy, R, L);
    let g = ctx.createRadialGradient(cx, cy, R * 0.92, cx, cy, R * 1.16);
    g.addColorStop(0, GC.aura[0]);
    g.addColorStop(1, GC.aura[1]);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cy, R * 1.16, 0, 7);
    ctx.fill();
    g = ctx.createRadialGradient(cx - R * 0.35, cy - R * 0.4, R * 0.05, cx, cy, R);
    g.addColorStop(0, GC.sea[0]);
    g.addColorStop(0.55, GC.sea[1]);
    g.addColorStop(1, GC.sea[2]);
    ctx.fillStyle = g;
    ctx.beginPath();
    pathC({ type: "Sphere" });
    ctx.fill();
    ctx.strokeStyle = GC.grat;
    ctx.lineWidth = 0.7;
    ctx.beginPath();
    pathC(grat);
    ctx.stroke();
    L.f.forEach((f, i) => {
      const es = NUM2ES[f.id] || EN2ES[f.properties.name];
      ctx.fillStyle = es && activeC.has(es) ? GC.landOn : GC.land[i % 4];
      ctx.beginPath();
      pathC(f);
      ctx.fill();
    });
    ctx.strokeStyle = GC.border;
    ctx.lineWidth = 0.6;
    ctx.beginPath();
    pathC(L.b);
    ctx.stroke();
    ctx.strokeStyle = GC.coastGlow;
    ctx.lineWidth = 3;
    ctx.beginPath();
    pathC(L.c);
    ctx.stroke();
    ctx.strokeStyle = GC.coast;
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    pathC(L.c);
    ctx.stroke();
    const sun = sunPos(new Date()),
      anti = [sun[0] + 180, -sun[1]];
    [
      [102, 0.05],
      [98, 0.06],
      [94, 0.08],
      [90, 0.3],
    ].forEach(([r, a]) => {
      ctx.fillStyle = `rgba(${GC.night},${a})`;
      ctx.beginPath();
      pathC(d3.geoCircle().center(anti).radius(r).precision(3)());
      ctx.fill();
    });
    const ctrS = proj.invert([cx, cy]);
    if (ctrS && d3.geoDistance(sun, ctrS) < 1.5) {
      const p = proj(sun),
        sg = ctx.createRadialGradient(p[0], p[1], 0, p[0], p[1], 26);
      sg.addColorStop(0, "rgba(255,236,150,.95)");
      sg.addColorStop(0.25, "rgba(255,214,90,.55)");
      sg.addColorStop(1, "rgba(255,214,90,0)");
      ctx.fillStyle = sg;
      ctx.beginPath();
      ctx.arc(p[0], p[1], 26, 0, 7);
      ctx.fill();
    }
    g = ctx.createRadialGradient(cx - R * 0.3, cy - R * 0.35, R * 0.2, cx, cy, R * 1.02);
    g.addColorStop(0, GC.shine[0]);
    g.addColorStop(0.6, GC.shine[1]);
    g.addColorStop(1, GC.shine[2]);
    ctx.fillStyle = g;
    ctx.beginPath();
    pathC({ type: "Sphere" });
    ctx.fill();
  }
  /* La Tierra de verdad abajo (WebGL) y encima, como en una pantalla de control, solo líneas de
     luz: meridianos, fronteras, costas y los países con música resaltados con el acento. */
  function paintEarth(cx, cy, R, L) {
    earth.draw(cx, cy, R, proj.rotate(), sunView(d3.geoRotation(proj.rotate()), sunPos(new Date())));
    ctx.strokeStyle = "rgba(255,255,255,.06)";
    ctx.lineWidth = 0.6;
    ctx.beginPath();
    pathC(grat);
    ctx.stroke();
    ctx.fillStyle = `rgba(${ACC},.10)`;
    ctx.beginPath();
    for (const f of L.f) {
      const es = NUM2ES[f.id] || EN2ES[f.properties.name];
      if (es && activeC.has(es)) pathC(f);
    }
    ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,.22)";
    ctx.lineWidth = 0.6;
    ctx.beginPath();
    pathC(L.b);
    ctx.stroke();
    ctx.strokeStyle = "rgba(255,255,255,.16)";
    ctx.lineWidth = 0.7;
    ctx.beginPath();
    pathC(L.c);
    ctx.stroke();
    // anillo de mira alrededor del globo, con marcas cada 10 grados que giran con la longitud
    const rr = R * 1.1,
      turn = -proj.rotate()[0] * (Math.PI / 180);
    ctx.strokeStyle = "rgba(255,255,255,.10)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(cx, cy, rr, 0, 7);
    ctx.stroke();
    ctx.beginPath();
    for (let i = 0; i < 36; i++) {
      const a = turn + (i * Math.PI) / 18,
        l = i % 9 ? 4 : 10;
      ctx.moveTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr);
      ctx.lineTo(cx + Math.cos(a) * (rr + l), cy + Math.sin(a) * (rr + l));
    }
    ctx.stroke();
  }
  const gRoute = svg.append("g"),
    gConn = svg.append("g"),
    gTrip = svg.append("g"),
    gPins = svg.append("g");
  /* sun position for the day and night line */
  const sunTick = () => {
    $("sunpill").textContent =
      `Día y noche en tiempo real, ${new Date().toLocaleTimeString("es-CL", { hour: "2-digit", minute: "2-digit" })} en tu hora`;
    paint();
  };
  setInterval(sunTick, 60000);
  /* sky: three depth layers, seeded so it never flickers */
  const sky = $("sky"),
    sctx = sky.getContext("2d"),
    fx = $("fx"),
    fctx = fx.getContext("2d");
  let skyL = [],
    fxL = null;
  const rnd = (() => {
    let s = 20261126;
    return () => (s = (s * 16807) % 2147483647) / 2147483647;
  })();
  const TEMP = ["#d4d4d8", "#e4e4e7", "#ffffff"]; // estrellas en blancos neutros
  function buildSky() {
    const dpr = Math.min(2, devicePixelRatio || 1),
      LW = W + 240,
      LH = H + 240;
    skyL = [
      // sin nebulosa de colores ni manchas desenfocadas: solo estrellas sobre fondo plano
      { n: Math.round((LW * LH) / 2600), r: [0.35, 0.8], a: [0.2, 0.55], par: 0.12 },
      { n: Math.round((LW * LH) / 16000), r: [0.8, 1.4], a: [0.45, 0.85], par: 0.3, glow: 1 },
    ].map((L) => {
      const c = document.createElement("canvas");
      c.width = LW * dpr;
      c.height = LH * dpr;
      const x = c.getContext("2d");
      x.scale(dpr, dpr);
      for (let i = 0; i < L.n; i++) {
        const px = rnd() * LW,
          py = rnd() * LH,
          r = L.r[0] + rnd() * (L.r[1] - L.r[0]),
          a = L.a[0] + rnd() * (L.a[1] - L.a[0]),
          col = TEMP[Math.floor(rnd() * TEMP.length)];
        const rr = L.glow ? r * 2.2 : r * 1.6,
          g = x.createRadialGradient(px, py, 0, px, py, rr);
        x.globalAlpha = a;
        g.addColorStop(0, "#fff");
        g.addColorStop(0.35, col);
        g.addColorStop(1, "rgba(0,0,0,0)");
        x.fillStyle = g;
        x.beginPath();
        x.arc(px, py, rr, 0, 7);
        x.fill();
        x.globalAlpha = 1;
      }
      return { c, par: L.par, LW, LH };
    });
    fxL = null; // sin polvo desenfocado en primer plano
  }
  function paintSky() {
    if (!skyL.length) return;
    const dpr = Math.min(2, devicePixelRatio || 1),
      r = proj.rotate();
    sctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    sctx.clearRect(0, 0, W, H);
    sctx.fillStyle = GC.sky[0];
    sctx.fillRect(0, 0, W, H);
    skyL.forEach((L) => {
      const ox = -((((r[0] * L.par * 3) % L.LW) + L.LW) % L.LW),
        oy = -120 + Math.max(-110, Math.min(110, r[1] * L.par * 2));
      sctx.drawImage(L.c, ox, oy, L.LW, L.LH);
      sctx.drawImage(L.c, ox + L.LW, oy, L.LW, L.LH);
    });
    paintFx(r);
  }
  function paintFx(r) {
    const dpr = Math.min(2, devicePixelRatio || 1);
    fctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    fctx.clearRect(0, 0, W, H);
    if (fxL) {
      const ox = -((((r[0] * fxL.par * 3) % fxL.LW) + fxL.LW) % fxL.LW),
        oy = -120 + Math.max(-110, Math.min(110, r[1] * fxL.par * 2));
      fctx.drawImage(fxL.c, ox, oy, fxL.LW, fxL.LH);
      fctx.drawImage(fxL.c, ox + fxL.LW, oy, fxL.LW, fxL.LH);
    }
  }
  /* country labels */
  function paintLabels() {
    const [cx, cy] = proj.translate(),
      ctr = proj.invert([cx, cy]);
    if (!ctr) return;
    const names = zoom >= 1.6,
      act = new Set([...activeC].map((c) => ACT_A3[c]));
    const boxes = [];
    const list = [...LABELS].sort((a, b) => act.has(b[0]) - act.has(a[0]) || b[4] - a[4]);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.lineJoin = "round";
    for (const L of list) {
      if (L[0] === "ATA") continue;
      if (d3.geoDistance([L[2], L[3]], ctr) > 1.25) continue;
      if (!act.has(L[0]) && L[4] * zoom * zoom < (names ? 6 : 14)) continue;
      const p = proj([L[2], L[3]]),
        a = act.has(L[0]),
        txt = names ? L[1] : L[0];
      ctx.font = `${a ? 800 : 600} ${names ? 12 : 10.5}px "Space Grotesk Variable", system-ui, sans-serif`;
      const w = ctx.measureText(txt).width + 8,
        h = names ? 16 : 14,
        bx = [p[0] - w / 2, p[1] - h / 2, w, h];
      if (boxes.some((b) => bx[0] < b[0] + b[2] && bx[0] + bx[2] > b[0] && bx[1] < b[1] + b[3] && bx[1] + bx[3] > b[1]))
        continue;
      boxes.push(bx);
      ctx.lineWidth = 3;
      ctx.strokeStyle = GC.label.halo;
      ctx.strokeText(txt, p[0], p[1]);
      ctx.fillStyle = a ? GC.label.on : GC.label.off;
      ctx.fillText(txt, p[0], p[1]);
    }
  }
  const arc = d3.arc(),
    pie = d3
      .pie()
      .sort(null)
      .value((d) => d[1]);
  let cityAgg = [],
    route = [],
    nowId = "",
    nowCity = "",
    lastShown = [];
  function setData(all) {
    activeC = new Set(all.map(app.countryOf));
    cityAgg = d3
      .rollups(
        all,
        (v) => {
          const by = d3
            .rollups(
              v,
              (w) => w.length,
              (d) => d.gen,
            )
            .sort((a, b) => b[1] - a[1]);
          return { n: v.length, by };
        },
        (d) => d.city,
      )
      .map(([k, o]) => ({ k, ...o, ll: [CITIES[k][3], CITIES[k][2]] }));
    if (street.isOpen()) street.setPoints(streetPts());
    route = [];
    if (app.filtered() && !app.state.focus && all.length <= 80) {
      const seq = all.filter((d) => d.year).sort((a, b) => a.year - b.year);
      seq.forEach((d) => {
        if (!route.length || route.at(-1).city !== d.city) route.push(d);
      });
      route = route.slice(0, 30);
    }
    const cities = new Set(route.map((d) => d.city));
    $("routePill").hidden = cities.size < 2;
    if (cities.size >= 2)
      $("routeTxt").textContent = `Ruta en el tiempo: ${route[0].year} a ${route.at(-1).year}, ${cities.size} lugares`;
    paint();
  }
  function paint() {
    paintSky();
    paintGlobe();
    paintLabels();
    paintPins();
  }
  function paintPins() {
    const ctr = proj.invert(proj.translate());
    if (!ctr) return;
    const segs = [];
    for (let i = 1; i < route.length; i++) segs.push({ k: i, a: route[i - 1], b: route[i] });
    const rs = gRoute.selectAll("path").data(segs, (s) => s.k);
    rs.enter()
      .append("path")
      .attr("class", "route")
      .merge(rs)
      .attr("stroke", (s) => GEN[s.b.gen].c)
      .attr("d", (s) =>
        pathS({
          type: "LineString",
          coordinates: [
            [CITIES[s.a.city][3], CITIES[s.a.city][2]],
            [CITIES[s.b.city][3], CITIES[s.b.city][2]],
          ],
        }),
      );
    rs.exit().remove();
    paintConn();
    const vis = [];
    for (const p of cityAgg) if (d3.geoDistance(p.ll, ctr) < 1.5) vis.push(p);
    if (moving) {
      gPins.attr("display", "none");
      for (const p of vis) {
        const xy = proj(p.ll);
        ctx.fillStyle = GEN[p.by[0][0]].c;
        ctx.beginPath();
        ctx.arc(xy[0], xy[1], 2 + Math.min(5, Math.log2(p.n + 1) * 0.8), 0, 7);
        ctx.fill();
      }
      return;
    }
    gPins.attr("display", null);
    const cell = Math.max(22, 40 - zoom * 3),
      cl = [];
    vis.sort(
      (a, b) =>
        (b.k === nowCity) - (a.k === nowCity) || (b.k === app.state.focus) - (a.k === app.state.focus) || b.n - a.n,
    );
    for (const p of vis) {
      const xy = proj(p.ll);
      let c = null;
      for (const q of cl) {
        const dx = q.xy[0] - xy[0],
          dy = q.xy[1] - xy[1];
        if (dx * dx + dy * dy < cell * cell) {
          c = q;
          break;
        }
      }
      if (c) {
        c.n += p.n;
        c.places.push(p.k);
        c.approx = c.approx && !!CITIES[p.k][4];
        c.ind = c.ind || app.INDCITY.has(p.k);
        for (const [g, n] of p.by) c.g.set(g, (c.g.get(g) || 0) + n);
      } else
        cl.push({
          k: p.k,
          xy,
          ll: p.ll,
          n: p.n,
          places: [p.k],
          g: new Map(p.by),
          approx: !!CITIES[p.k][4],
          ind: app.INDCITY.has(p.k),
        });
    }
    cl.forEach((c) => {
      c.by = [...c.g].sort((a, b) => b[1] - a[1]);
    });
    const lbl = new Set(
      [...cl]
        .sort((a, b) => b.n - a.n)
        .slice(0, zoom >= 2.4 ? 40 : zoom >= 1.6 ? 18 : 8)
        .map((c) => c.k),
    );
    const hot = (c) => c.places.includes(nowCity);
    const sel = gPins.selectAll("g.pin").data(cl, (c) => c.k);
    const en = sel.enter().append("g").attr("class", "pin").attr("tabindex", 0).attr("role", "button");
    en.append("circle")
      .attr("class", "sonar")
      .style("animation-delay", (c) => -(hash(c.k) % 28) / 10 + "s");
    en.append("circle").attr("class", "bg");
    en.append("g").attr("class", "ring");
    en.append("circle").attr("class", "core").attr("fill", "#fff");
    en.append("text")
      .attr("class", "num")
      .attr("text-anchor", "middle")
      .attr("dy", "0.35em")
      .attr("font-weight", 800)
      .attr("fill", GC.pin.num)
      .style("pointer-events", "none");
    en.append("text").attr("class", "clabel");
    en.on("click", (e, c) => {
      e.stopPropagation();
      pinClick(c);
    }).on("keydown", (e, c) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        pinClick(c);
      }
    });
    const m = en
      .merge(sel)
      .attr("transform", (c) => `translate(${c.xy[0]},${c.xy[1]})`)
      .classed("approx", (c) => c.approx)
      .classed("ind", (c) => c.ind)
      .attr(
        "aria-label",
        (c) =>
          `${CITIES[c.k][0]}${c.places.length > 1 ? ` y ${c.places.length - 1} lugares cercanos` : ""}: ${fmtN(c.n)} canciones${c.ind ? ", con artistas de GLOBMUSIC" : ""}${c.approx ? ". Ubicación aproximada: solo se conoce el país" : ""}`,
      );
    const R = (c) => 7 + Math.log2(c.n + 1) * 2.6;
    m.select(".sonar")
      .attr("r", R)
      .attr("stroke", (c) => GEN[c.by[0][0]].c);
    m.select(".bg")
      .attr("r", (c) => R(c) + (hot(c) ? 7 : 2.5))
      .attr("fill", (c) => (hot(c) ? GC.pin.hot : GC.pin.base))
      .attr("opacity", (c) => (hot(c) ? 0.95 : 0.55));
    m.select(".core")
      .attr("r", (c) => (c.n > 1 ? R(c) * 0.55 : R(c) * 0.32))
      .attr("fill", (c) => (c.ind ? GC.pin.hot : "#fff"));
    m.select(".num")
      .attr("font-size", (c) => (c.n >= 1000 ? 8.5 : 10))
      .text((c) => (c.n > 1 ? fmtK(c.n) : ""));
    m.select(".clabel")
      .attr("x", (c) => R(c) + 6)
      .attr("dy", "0.35em")
      .text((c) =>
        lbl.has(c.k) || c.k === app.state.focus || hot(c) || c.ind
          ? (c.ind ? "★ " : "") + CITIES[c.k][0] + (c.places.length > 1 ? ` +${c.places.length - 1}` : "")
          : "",
      );
    m.select(".ring").each(function (c) {
      const r = R(c);
      const s = d3
        .select(this)
        .selectAll("path")
        .data(pie(c.by.slice(0, 6)));
      s.enter()
        .append("path")
        .merge(s)
        .attr("fill", (a) => GEN[a.data[0]].c)
        .attr("d", (a) =>
          arc({ innerRadius: r * 0.55, outerRadius: r, startAngle: a.startAngle, endAngle: a.endAngle }),
        );
      s.exit().remove();
    });
    sel.exit().remove();
  }
  const pinClick = (c) => {
    if (c.places.length === 1 || zoom >= 4.5) pickCity(c.k);
    else {
      stopAll();
      flyTo(c.ll, Math.min(6, Math.max(zoom * 2, 2.4)));
    }
  };
  let connTo = [];
  function paintConn() {
    const s1 = gConn.selectAll("path").data(nowCity ? connTo : [], (d) => d.k);
    s1.enter()
      .append("path")
      .attr("class", "conn")
      .merge(s1)
      .attr("stroke", (d) => GEN[d.g].c)
      .attr("d", (d) => pathS({ type: "LineString", coordinates: [d.a, d.b] }));
    s1.exit().remove();
    const segs = [];
    if (app.player.mode === "viaje")
      for (let i = 1; i <= app.player.qi && i < app.player.queue.length; i++) {
        const a = app.byId(app.player.queue[i - 1]),
          b = app.byId(app.player.queue[i]);
        if (a && b && a.city !== b.city)
          segs.push({
            k: a.id + b.id,
            a: [CITIES[a.city][3], CITIES[a.city][2]],
            b: [CITIES[b.city][3], CITIES[b.city][2]],
          });
      }
    const s2 = gTrip.selectAll("path").data(segs, (d) => d.k);
    s2.enter()
      .append("path")
      .attr("class", "tripl")
      .merge(s2)
      .attr("d", (d) => pathS({ type: "LineString", coordinates: [d.a, d.b] }));
    s2.exit().remove();
  }
  const ro = new ResizeObserver(() => {
    size();
    street.resize();
  });
  ro.observe($("globe"));
  const motion = () => {
    moving = true;
    clearTimeout(settle);
    settle = setTimeout(() => {
      moving = false;
      paint();
    }, 140);
  };
  const stopAll = () => {
    auto = false;
    app.stopTour();
    app.stopYears();
  };
  svg.call(
    d3
      .drag()
      .on("start", stopAll)
      .on("drag", (e) => {
        const r = proj.rotate(),
          k = 70 / proj.scale();
        proj.rotate([r[0] + e.dx * k, Math.max(-80, Math.min(80, r[1] - e.dy * k))]);
        motion();
        paint();
      }),
  );
  svg.on("click", (e) => {
    const ll = proj.invert(d3.pointer(e));
    if (!ll) return;
    const L = HI || LO;
    const f = L.f.find((f) => d3.geoContains(f, ll));
    const es = f && (NUM2ES[f.id] || EN2ES[f.properties.name]);
    if (es && app.countries.includes(es)) {
      stopAll();
      app.state.country = app.state.country === es ? "" : es;
      $("country").value = app.state.country;
      app.state.focus = "";
      app.showList();
      app.render();
    }
  });
  /* mapa de calles: pasado el zoom máximo del globo se entra a un mapa real (src/globe/street.js) */
  const ZMAX = 6;
  const streetPts = () => cityAgg.map((p) => ({ k: p.k, ll: p.ll, n: p.n, c: GEN[p.by[0][0]].c }));
  const street = createStreet($("street"), {
    info: (k) => {
      const c = CITIES[k];
      return c && { name: c[0], country: c[1], lat: c[2], lng: c[3], approx: !!c[4] };
    },
    onPick: (k) => pickCity(k),
    onExit: ({ lng, lat, zoom: mz }) => {
      // vuelve al globo mirando el mismo punto, un poco más lejos que el zoom de entrada
      proj.rotate([-lng, -Math.max(-80, Math.min(80, lat))]);
      zoom = Math.max(1, Math.min(ZMAX - 1, (512 * 2 ** mz) / (2 * Math.PI * base)));
      proj.scale(base * zoom);
      $("zst").setAttribute("aria-pressed", "false");
      $("zst").focus({ preventScroll: true });
      paint();
    },
  });
  // centro de lo que se ve del globo, en [lng, lat]
  const viewCenter = () => proj.invert([W / 2, H / 2 - yOff()]) || [-proj.rotate()[0], -proj.rotate()[1]];
  const openStreet = (ll = viewCenter(), mz = mercZoom(base * zoom) + 0.6, pick) => {
    stopAll();
    street.setPoints(streetPts());
    $("zst").setAttribute("aria-pressed", "true");
    street.open(ll, mz, { pick });
  };
  // «Ver calles» de un lugar: la ciudad de cerca; si solo se conoce el país, el país entero
  const streetAt = (k) => {
    const c = CITIES[k];
    if (c) openStreet([c[3], c[2]], c[4] ? 5 : 13, k);
  };
  const setZoom = (z) => {
    if (street.isOpen()) return;
    if (z > ZMAX && zoom >= ZMAX - 1e-6) return openStreet();
    zoom = Math.max(1, Math.min(ZMAX, z));
    proj.scale(base * zoom);
    motion();
    paint();
  };
  $("zin").onclick = () => {
    auto = false;
    if (street.isOpen()) street.zoomBy(1);
    else setZoom(zoom * 1.5);
  };
  $("zout").onclick = () => (street.isOpen() ? street.zoomBy(-1) : setZoom(zoom / 1.5));
  $("zst").onclick = () => {
    if (street.isOpen()) street.exit();
    else if (app.state.focus) streetAt(app.state.focus);
    else openStreet(viewCenter(), Math.max(mercZoom(base * zoom) + 0.6, 5));
  };
  $("focusStreet").onclick = () => app.state.focus && streetAt(app.state.focus);
  $("g").addEventListener(
    "wheel",
    (e) => {
      e.preventDefault();
      auto = false;
      setZoom(zoom * (e.deltaY < 0 ? 1.15 : 1 / 1.15));
    },
    { passive: false },
  );
  d3.timer(() => {
    if (!auto) return;
    const r = proj.rotate();
    proj.rotate([r[0] + 0.06, r[1]]);
    motion();
    paint();
  });
  const flyTo = (ll, z) => {
    const from = proj.rotate(),
      to = [-ll[0], -ll[1]],
      z0 = zoom,
      z1 = z || zoom;
    if (app.RM) {
      proj.rotate(to);
      zoom = z1;
      proj.scale(base * zoom);
      paint();
      return;
    }
    const it = d3.interpolate(from, to);
    d3.transition()
      .duration(1000)
      .tween("rot", () => (t) => {
        proj.rotate(it(t));
        zoom = z0 + (z1 - z0) * t;
        proj.scale(base * zoom);
        motion();
        paint();
      });
  };
  // zoom de antes de elegir un lugar: al soltarlo, el globo vuelve a esa distancia
  let preFocusZoom = 0;
  const pickCity = (k) => {
    stopAll();
    if (!app.state.focus) preFocusZoom = zoom;
    app.state.focus = k;
    app.state.open = "";
    app.showList();
    app.render();
    flyTo([CITIES[k][3], CITIES[k][2]], Math.max(zoom, 2.2));
  };
  // auto, connTo, lastShown, nowCity, nowId, preFocusZoom y zoom cambian: se leen y escriben por aquí
  return {
    get auto() {
      return auto;
    },
    set auto(v) {
      auto = v;
    },
    get connTo() {
      return connTo;
    },
    set connTo(v) {
      connTo = v;
    },
    get lastShown() {
      return lastShown;
    },
    set lastShown(v) {
      lastShown = v;
    },
    get nowCity() {
      return nowCity;
    },
    set nowCity(v) {
      nowCity = v;
    },
    get nowId() {
      return nowId;
    },
    set nowId(v) {
      nowId = v;
    },
    get preFocusZoom() {
      return preFocusZoom;
    },
    set preFocusZoom(v) {
      preFocusZoom = v;
    },
    get zoom() {
      return zoom;
    },
    set zoom(v) {
      zoom = v;
    },
    flyTo,
    paintPins,
    pickCity,
    proj,
    setData,
    size,
    stopAll,
    street,
    sunTick,
  };
}
