// El cielo detrás del globo: tres capas de estrellas con profundidad, fijas por semilla para que
// nunca titilen, y un primer plano de polvo desenfocado. Se mueven con la rotación del globo (paralaje).
const rnd = (() => {
  let s = 20261126;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
})();
const TEMP = ["#bfefff", "#e6f6ff", "#ffffff", "#ffd6f3", "#c8d4ff"];
const dprOf = () => Math.min(2, devicePixelRatio || 1);

/**
 * sky y fx: los lienzos de fondo y de primer plano. bg: [color del centro, color del borde].
 * Devuelve resize(W, H, dpr), que ajusta los lienzos y rehace las capas, y paint(rotate).
 */
export function createSky(sky, fx, bg) {
  const sctx = sky.getContext("2d"),
    fctx = fx.getContext("2d");
  let W = 0,
    H = 0,
    skyL = [],
    fxL = null;

  function build() {
    const dpr = dprOf(),
      LW = W + 240,
      LH = H + 240;
    skyL = [
      { n: Math.round((LW * LH) / 2600), r: [0.35, 0.8], a: [0.25, 0.7], par: 0.12, band: 1 },
      { n: Math.round((LW * LH) / 16000), r: [0.8, 1.4], a: [0.55, 1], par: 0.3, glow: 1 },
      { n: 9, r: [5, 11], a: [0.05, 0.11], par: 0.9, bokeh: 1 },
    ].map((L) => {
      const c = document.createElement("canvas");
      c.width = LW * dpr;
      c.height = LH * dpr;
      const x = c.getContext("2d");
      x.scale(dpr, dpr);
      if (L.band) {
        for (let i = 0; i < 140; i++) {
          const px = (i / 140) * LW,
            py = LH * (0.5 + 0.18 * Math.sin((px / LW) * Math.PI * 2)),
            rr = 70 + rnd() * 110,
            g = x.createRadialGradient(px, py, 0, px, py, rr);
          g.addColorStop(0, i % 3 ? "rgba(46,200,255,.035)" : "rgba(255,62,200,.025)");
          g.addColorStop(1, "rgba(46,200,255,0)");
          x.fillStyle = g;
          x.fillRect(px - rr, py - rr, rr * 2, rr * 2);
        }
      }
      for (let i = 0; i < L.n; i++) {
        const px = rnd() * LW,
          py =
            L.band && rnd() < 0.35
              ? LH * (0.5 + 0.18 * Math.sin((px / LW) * Math.PI * 2)) + (rnd() - 0.5) * 120
              : rnd() * LH,
          r = L.r[0] + rnd() * (L.r[1] - L.r[0]),
          a = L.a[0] + rnd() * (L.a[1] - L.a[0]),
          col = TEMP[Math.floor(rnd() * TEMP.length)];
        const rr = L.bokeh ? r : L.glow ? r * 3.2 : r * 2,
          g = x.createRadialGradient(px, py, 0, px, py, rr);
        if (L.bokeh) {
          g.addColorStop(0, `rgba(150,230,255,${a})`);
          g.addColorStop(0.75, `rgba(150,230,255,${a * 0.8})`);
          g.addColorStop(1, "rgba(150,230,255,0)");
        } else {
          x.globalAlpha = a;
          g.addColorStop(0, "#fff");
          g.addColorStop(L.glow ? 0.18 : 0.35, col);
          g.addColorStop(1, "rgba(0,0,0,0)");
        }
        x.fillStyle = g;
        x.beginPath();
        x.arc(px, py, rr, 0, 7);
        x.fill();
        x.globalAlpha = 1;
      }
      return { c, par: L.par, LW, LH };
    });
    // Primer plano, como si la cámara enfocara el globo: polvo grande y desenfocado que pasa
    // delante y se mueve más rápido que las estrellas. Nunca tapa el centro.
    const c = document.createElement("canvas"),
      x = c.getContext("2d");
    c.width = LW * dpr;
    c.height = LH * dpr;
    x.scale(dpr, dpr);
    x.filter = "blur(7px)";
    for (let i = 0, n = 0; n < 9 && i < 200; i++) {
      const px = rnd() * LW,
        py = rnd() * LH,
        r = 14 + rnd() * 34,
        a = 0.05 + rnd() * 0.08;
      if (Math.hypot((px - LW / 2) / LW, (py - LH / 2) / LH) < 0.3) continue;
      n++;
      x.fillStyle = n % 3 ? `rgba(120,225,255,${a})` : `rgba(255,90,210,${a * 0.8})`;
      x.beginPath();
      x.arc(px, py, r, 0, 7);
      x.fill();
    }
    fxL = { c, par: 1.7, LW, LH };
  }

  function paintFx(r) {
    const dpr = dprOf();
    fctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    fctx.clearRect(0, 0, W, H);
    if (fxL) {
      const ox = -((((r[0] * fxL.par * 3) % fxL.LW) + fxL.LW) % fxL.LW),
        oy = -120 + Math.max(-110, Math.min(110, r[1] * fxL.par * 2));
      fctx.drawImage(fxL.c, ox, oy, fxL.LW, fxL.LH);
      fctx.drawImage(fxL.c, ox + fxL.LW, oy, fxL.LW, fxL.LH);
    }
    // bordes más oscuros: el ojo va al centro, como en una foto con poca profundidad de campo
    const vg = fctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.42, W / 2, H / 2, Math.hypot(W, H) * 0.62);
    vg.addColorStop(0, "rgba(1,2,7,0)");
    vg.addColorStop(1, "rgba(1,2,7,.55)");
    fctx.fillStyle = vg;
    fctx.fillRect(0, 0, W, H);
  }

  return {
    resize(w, h, dpr) {
      W = w;
      H = h;
      sky.width = W * dpr;
      sky.height = H * dpr;
      fx.width = W * dpr;
      fx.height = H * dpr;
      build();
    },
    // r: rotación del globo [lon, lat]
    paint(r) {
      if (!skyL.length) return;
      const dpr = dprOf();
      sctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      sctx.clearRect(0, 0, W, H);
      const vg = sctx.createRadialGradient(W / 2, H / 2, 0, W / 2, H / 2, Math.max(W, H) * 0.75);
      vg.addColorStop(0, bg[0]);
      vg.addColorStop(1, bg[1]);
      sctx.fillStyle = vg;
      sctx.fillRect(0, 0, W, H);
      skyL.forEach((L) => {
        const ox = -((((r[0] * L.par * 3) % L.LW) + L.LW) % L.LW),
          oy = -120 + Math.max(-110, Math.min(110, r[1] * L.par * 2));
        sctx.drawImage(L.c, ox, oy, L.LW, L.LH);
        sctx.drawImage(L.c, ox + L.LW, oy, L.LW, L.LH);
      });
      paintFx(r);
    },
  };
}
