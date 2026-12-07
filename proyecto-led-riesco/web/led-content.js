/* Contenido LED «Atardeceres» – loop de 20 s para pantalla 26 × 6 m.
   createLedContent(canvas, {rays, text}) devuelve paint(t, seams).
   rays: máscara blanca de los rayos (880×880); text: texto con sombra (880×880).
   Línea de tiempo: 0–2,8 s sale el sol · 2,8–16 s rayos girando, respiración y brillos ·
   16–17,2 s golpe de luz · 17,2–20 s el sol se pone. Vuelve a empezar sin corte. */
(function () {
  const LOOP = 20;
  const C0 = '#e68433', C1 = '#d9c545';
  const easeOut = (x) => 1 - (1 - x) ** 3;
  const easeIn = (x) => x ** 3;
  const easeBack = (x) => 1 + 2.2 * (x - 1) ** 3 + 1.2 * (x - 1) ** 2;
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

  function rng(seed) {
    let s = seed;
    return () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
  }

  window.createLedContent = function (cv, img) {
    const cx = cv.getContext('2d');
    const off = document.createElement('canvas');
    const ox = off.getContext('2d');
    const r = rng(7);
    const embers = Array.from({ length: 90 }, () => ({ x: r(), y: r(), s: 0.4 + r() * 1.2, v: 0.02 + r() * 0.05, f: r() * 6.28 }));

    function timeline(p) {
      if (p < 2.8) { const e = easeOut(p / 2.8); return { y: 1 - e, a: e, rs: 0.7 + 0.3 * easeBack(p / 2.8), hit: 0 }; }
      if (p < 16) return { y: 0, a: 1, rs: 1, hit: 0 };
      if (p < 17.2) { const k = (p - 16) / 1.2; return { y: 0, a: 1, rs: 1 + 0.12 * Math.sin(Math.PI * k), hit: k }; }
      const e = easeIn((p - 17.2) / 2.8);
      return { y: e, a: 1 - e, rs: 1, hit: 0 };
    }

    return function paint(t, seams = true) {
      const W = cv.width, H = cv.height, u = H / 384;
      const p = ((t % LOOP) + LOOP) % LOOP;
      const tl = timeline(p);
      const hy = H * 0.88;
      const S = H * 0.84;
      const sx = W / 2, sy = H * 0.45 + tl.y * H * 0.62;
      const vis = tl.a;

      // Cielo de atardecer
      const sky = cx.createLinearGradient(0, 0, 0, hy);
      sky.addColorStop(0, '#0d0722');
      sky.addColorStop(0.45, `hsl(${300 + vis * 10},45%,${14 + vis * 6}%)`);
      sky.addColorStop(0.78, `hsl(${352 + vis * 6},62%,${30 + vis * 12}%)`);
      sky.addColorStop(1, `hsl(${24 + vis * 6},85%,${45 + vis * 13}%)`);
      cx.fillStyle = sky;
      cx.fillRect(0, 0, W, hy);
      const sea = cx.createLinearGradient(0, hy, 0, H);
      sea.addColorStop(0, '#4a1838');
      sea.addColorStop(1, '#12081a');
      cx.fillStyle = sea;
      cx.fillRect(0, hy, W, H - hy);

      cx.globalCompositeOperation = 'lighter';
      // Halo del sol
      const glow = cx.createRadialGradient(sx, sy, 0, sx, sy, H * 1.1);
      glow.addColorStop(0, `rgba(255,180,90,${0.42 * vis})`);
      glow.addColorStop(0.35, `rgba(255,120,60,${0.22 * vis})`);
      glow.addColorStop(1, 'rgba(0,0,0,0)');
      cx.fillStyle = glow;
      cx.fillRect(0, 0, W, hy);

      // Rayos de luz volumétricos
      cx.save();
      cx.beginPath();
      cx.rect(0, 0, W, hy);
      cx.clip();
      const n = 20;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + t * 0.05;
        const w = 0.035 + 0.02 * Math.sin(i * 1.7 + t * 0.6);
        const L = W * 0.62;
        const g = cx.createRadialGradient(sx, sy, S * 0.3, sx, sy, L);
        g.addColorStop(0, `rgba(255,200,120,${0.12 * vis})`);
        g.addColorStop(1, 'rgba(255,120,60,0)');
        cx.fillStyle = g;
        cx.beginPath();
        cx.moveTo(sx, sy);
        cx.lineTo(sx + Math.cos(a - w) * L, sy + Math.sin(a - w) * L);
        cx.lineTo(sx + Math.cos(a + w) * L, sy + Math.sin(a + w) * L);
        cx.fill();
      }
      cx.restore();

      // Reflejo en el agua
      for (let y = hy + 2 * u; y < H; y += 5 * u) {
        const k = (y - hy) / (H - hy);
        const half = (S * 0.35 + Math.sin(y * 0.15 + t * 2.2) * 30 * u) * (1 - k * 0.4);
        const off2 = Math.sin(y * 0.3 + t * 1.3) * 12 * u;
        cx.fillStyle = `rgba(255,170,80,${(0.45 - k * 0.35) * vis})`;
        cx.fillRect(sx - half + off2, y, half * 2, 2 * u);
      }
      cx.fillStyle = `rgba(255,210,150,${0.7 * vis})`;
      cx.fillRect(0, hy - 1 * u, W, 2 * u);

      // Brasas que suben
      for (const e of embers) {
        const yy = ((e.y - t * e.v) % 1 + 1) % 1;
        const fl = 0.5 + 0.5 * Math.sin(t * 3 + e.f);
        cx.fillStyle = `rgba(255,${150 + 80 * fl},90,${0.55 * fl * (0.3 + 0.7 * vis)})`;
        cx.beginPath();
        cx.arc(e.x * W, yy * hy, e.s * 2 * u, 0, 6.283);
        cx.fill();
      }
      cx.globalCompositeOperation = 'source-over';

      if (img && img.text && vis > 0.001) {
        cx.save();
        cx.beginPath();
        cx.rect(0, 0, W, hy);
        cx.clip();
        cx.globalAlpha = vis;
        // Disco solar detrás del texto
        const disc = cx.createRadialGradient(sx, sy, 0, sx, sy, S * 0.27);
        disc.addColorStop(0, '#ffc25a');
        disc.addColorStop(0.75, '#ee8a36');
        disc.addColorStop(1, 'rgba(240,120,50,0)');
        cx.fillStyle = disc;
        cx.beginPath();
        cx.arc(sx, sy, S * 0.27, 0, 6.283);
        cx.fill();
        // Rayos del logo girando con su degradé original
        const R = Math.ceil(S * tl.rs);
        if (img.rays) {
        off.width = off.height = R;
        ox.save();
        ox.translate(R / 2, R / 2);
        ox.rotate(t * 0.12 + Math.sin(t * 0.4) * 0.05);
        ox.drawImage(img.rays, -R / 2, -R / 2, R, R);
        ox.restore();
        ox.globalCompositeOperation = 'source-in';
        const rg = ox.createLinearGradient(0, 0, R, 0);
        rg.addColorStop(0, C0);
        rg.addColorStop(1, C1);
        ox.fillStyle = rg;
        ox.fillRect(0, 0, R, R);
        ox.globalCompositeOperation = 'source-over';
        cx.shadowColor = 'rgba(40,6,30,0.7)';
        cx.shadowBlur = 16 * u;
        cx.drawImage(off, sx - R / 2, sy - R / 2);
        cx.shadowBlur = 0;
        cx.shadowColor = 'transparent';
        }
        // Texto con respiración y brillo que lo cruza
        const br = 1 + 0.015 * Math.sin((p / 4) * Math.PI * 2);
        const T = Math.ceil(S * br);
        off.width = off.height = T;
        ox.drawImage(img.text, 0, 0, T, T);
        for (const s0 of [4.5, 9.5, 14.5]) {
          const k = (p - s0) / 1.0;
          if (k > 0 && k < 1) {
            const bx = -T * 0.3 + k * T * 1.6;
            const sg = ox.createLinearGradient(bx - T * 0.12, 0, bx + T * 0.12, T * 0.2);
            sg.addColorStop(0, 'rgba(255,230,170,0)');
            sg.addColorStop(0.5, 'rgba(255,200,110,0.85)');
            sg.addColorStop(1, 'rgba(255,230,170,0)');
            ox.globalCompositeOperation = 'source-atop';
            ox.fillStyle = sg;
            ox.fillRect(0, 0, T, T);
            ox.globalCompositeOperation = 'source-over';
          }
        }
        cx.drawImage(off, sx - T / 2, sy - T / 2);
        cx.restore();
      }

      // Golpe de luz que barre toda la pantalla
      if (tl.hit > 0) {
        const bx = -W * 0.2 + tl.hit * W * 1.4;
        const wg = cx.createLinearGradient(bx - W * 0.15, 0, bx + W * 0.15, 0);
        wg.addColorStop(0, 'rgba(255,220,160,0)');
        wg.addColorStop(0.5, `rgba(255,230,180,${0.45 * Math.sin(Math.PI * tl.hit)})`);
        wg.addColorStop(1, 'rgba(255,220,160,0)');
        cx.globalCompositeOperation = 'lighter';
        cx.fillStyle = wg;
        cx.fillRect(0, 0, W, H);
        cx.globalCompositeOperation = 'source-over';
      }

      // Juntas de gabinete 500 × 500 mm (52 × 12)
      if (seams) {
        cx.strokeStyle = 'rgba(0,0,0,0.35)';
        cx.lineWidth = Math.max(1, u * 0.8);
        cx.beginPath();
        for (let i = 1; i < 52; i++) { const x = Math.round((i * W) / 52) + 0.5; cx.moveTo(x, 0); cx.lineTo(x, H); }
        for (let j = 1; j < 12; j++) { const y = Math.round((j * H) / 12) + 0.5; cx.moveTo(0, y); cx.lineTo(W, y); }
        cx.stroke();
      }
    };
  };
  window.createLedContent.LOOP = LOOP;
  window.createLedContent.clamp = clamp;
})();
