// Buscador de la app (antes en src/main.js): sugerencias mientras se escribe, búsqueda en lenguaje
// natural («rock de Concepción años 90»), YouTube Music para lo que no está en el mapa y la
// biblioteca como respaldo cuando YouTube no responde.
// setupSearch(app) arma todo y devuelve lo que usa el resto de la app. `app` (src/app/ctx.js) da
// acceso, siempre al día, al estado y las funciones que siguen en main.js.
import * as d3 from "d3";
import { CITIES, ADJ } from "../data/places.js";
import { GEN, DESC, FAMSYN } from "../data/genres.js";
import { parseQuery, subsByLength } from "../lib/search.js";
import { looseFind } from "../lib/fallback.js";
import { rank, score, span } from "../lib/rank.js";
import { store, esc, norm, normA, ini } from "../lib/util.js";
import { searchSongs } from "../lib/youtubeMusicService.js";

const $ = (id) => document.getElementById(id);

export function setupSearch(app) {
  /* friendly search */
  // artistas de lo ya descargado, agrupados: nombre normalizado, cuántas fichas tiene y la primera.
  // Se rehace solo cuando cambian los datos.
  let artIx = null,
    artIxN = -1;
  function artIndex() {
    if (artIxN === app.DATA.length && artIx) return artIx;
    const m = new Map();
    for (const d of app.DATA) {
      const k = normA(d.art);
      const a = m.get(k);
      if (a) a.c++;
      else m.set(k, { n: norm(d.art), d, c: 1 });
    }
    artIx = [...m.values()];
    artIxN = app.DATA.length;
    return artIx;
  }
  const soN = (d) => d._s || (d._s = norm(d.song || d.obra));
  // estilos y géneros para buscar por nombre (los géneros pesan más a igual coincidencia)
  const styleList = () =>
    subsByLen.map(([s, i]) => ({ s, i, n: norm(s) })).concat(GEN.map((g, i) => ({ s: g.n, i, n: norm(g.n), g: 1 })));
  // el estilo más parecido a t, para corregir errores de tipeo ("cumbai")
  const typoStyle = (t) => rank(t, styleList(), (x) => x.n, { max: 1, weight: (x) => x.g || 0 })[0];
  // se aceptan errores de tipeo en un artista solo si t es largo y no se parece más a un estilo
  const typoOk = (t) => t.length >= 5 && !typoStyle(t);
  // el mejor artista para el texto t
  const bestArt = (t) => rank(t, artIndex(), (x) => x.n, { max: 1, weight: (x) => x.c, fuzzy: typoOk(t) })[0]?.d;
  let subsByLen = subsByLength(GEN);
  let cityByLen = Object.entries(CITIES).sort((a, b) => b[1][0].length - a[1][0].length);
  // búsqueda en lenguaje natural (src/lib/search.js) con el vocabulario de lo ya descargado
  const parseQ = (raw) =>
    parseQuery(raw, {
      subsByLen,
      cityByLen,
      countries: app.countries,
      adj: ADJ,
      famSyn: FAMSYN,
      findArt: (t) => (bestArt(t) || app.DATA.find((d) => soN(d) === t))?.id,
    });
  // lo que se entendió de una búsqueda, en palabras: ["estilo rock", "lugar Concepción", …]
  function qBits(p) {
    const bits = [];
    if (p.subs.length) bits.push(`estilo ${p.subs.join(" y ")}`);
    else if (p.gens.length) bits.push(`estilo ${p.gens.map((g) => GEN[g].n).join(" y ")}`);
    if (p.city) bits.push(`lugar ${CITIES[p.city][0]}`);
    else if (p.country) bits.push(`país ${p.country}`);
    if (p.y0) bits.push(`años ${p.y0} a ${p.y1}`);
    return bits;
  }
  // búsquedas recientes, solo en este navegador
  const RECENT_N = 6;
  let recent = store
    .get("gm-recent", [])
    .filter((x) => typeof x === "string")
    .slice(0, RECENT_N);
  function remember(raw) {
    const q = raw.trim().slice(0, 80);
    if (q.length < 2) return;
    recent = [q, ...recent.filter((x) => norm(x) !== norm(q))].slice(0, RECENT_N);
    store.set("gm-recent", recent);
  }
  function applyQ(raw, fixedFrom) {
    const p = parseQ(raw);
    const tg = p.gens.length ? p.gens[0] : -1;
    if (tg >= 0 && !app.LOADED.has(tg)) {
      app.ensureGenre(tg).then(() => applyQ(raw, fixedFrom));
      return;
    }
    // un artista de un género que todavía no se descargó: se cambia a ese género
    if (!p.art && !p.subs.length && !p.gens.length && !p.city && !p.country && !p.y0) {
      const hit = app.findArtist(norm(raw));
      if (hit && !app.LOADED.has(hit.g)) {
        app.goGenre(hit.g);
        app.ensureGenre(hit.g).then(() => applyQ(raw));
        return;
      }
      // un error de tipeo en un estilo ("cumbai"): se busca el estilo más parecido
      const fix = !hit && !fixedFrom && typoStyle(norm(raw));
      if (fix) {
        $("q").value = fix.s;
        applyQ(fix.s, raw);
        return;
      }
    }
    remember(raw);
    if (p.art) {
      $("learn").hidden = true;
      const a = app.IDX.get(p.art);
      if (a && a.gen !== app.state.gen) app.goGenre(a.gen);
      app.openCard(p.art);
      return;
    }
    // nada de la biblioteca: se busca directo en YouTube
    if (!qBits(p).length && !fixedFrom) {
      liveSearch(raw);
      return;
    }
    app.stopAll();
    // un género a la vez: el de la búsqueda, o se mantiene el elegido
    if (p.gens.length) app.state.gen = p.gens[0];
    app.state.sub = p.subs[0] || "";
    app.state.allSubs = false;
    app.syncUrl(true);
    app.state.country = p.country || "";
    app.state.focus = p.city || "";
    // una época en la búsqueda («años 70») lleva a su primer lustro; si no, se queda el elegido
    if (p.y0) app.state.lk = String(p.y0);
    $("country").value = app.state.country;
    app.showList();
    app.render();
    const bits = qBits(p);
    const n = app.DATA.filter(app.match).filter((d) => !app.state.focus || d.city === app.state.focus).length;
    const sk = p.subs[0] || (p.gens.length ? GEN[p.gens[0]].n : ""),
      gi = p.gens[0];
    let html = fixedFrom
      ? `<p class="text-[13px] text-dim">No encontré «${esc(fixedFrom)}»; busqué «${esc(raw)}».</p>`
      : "";
    html += bits.length
      ? `<p class="font-bold">Entendí: ${esc(bits.join(", "))}. Encontré ${n} ${n === 1 ? "ficha" : "fichas"}.</p>`
      : `<p class="font-bold">No reconocí un artista, estilo, lugar ni época en «${esc(raw)}».</p><p>Prueba con un artista, un estilo (cumbia, tango, rock nacional), un lugar (Lima, Chile) o una década (años 70), o <button class="linkbtn" type="button" id="qYt">búscalo en YouTube</button>.</p>`;
    if (sk && DESC[sk]) {
      const where = d3
        .rollups(
          app.DATA.filter((d) => (p.subs.length ? d.sub === sk : d.gen === gi)),
          (v) => v.length,
          (d) => d.city,
        )
        .sort((a, b) => b[1] - a[1])
        .slice(0, 3)
        .map(([c]) => CITIES[c][0]);
      html += `<div class="mt-2.5 mb-1 border-l-4 border-(--c) py-1.5 pl-3 text-sm" style="--c:${GEN[gi].c}"><b class="block text-base">Qué es ${esc(sk)}</b>${esc(DESC[sk])}${where.length ? ` En el mapa: ${esc(where.join(", "))}.` : ""}</div>`;
    }
    html += `<button class="linkbtn" type="button" id="undoQ">Quitar esta búsqueda</button>`;
    $("learn").innerHTML = LEARN_X + html;
    $("learn").hidden = false;
    $("undoQ").onclick = () => {
      $("q").value = "";
      $("learn").hidden = true;
      $("reset").click();
    };
    if ($("qYt")) $("qYt").onclick = () => liveSearch(raw);
    if (p.city) {
      const c = CITIES[p.city];
      app.flyTo([c[3], c[2]], Math.max(app.zoom, 2.2));
    }
    $("learn").scrollIntoView({ behavior: app.RM ? "auto" : "smooth", block: "nearest" });
  }
  // Búsqueda en YouTube Music (/api/musica, src/lib/youtubeMusicService.js) de lo que no está en la
  // biblioteca. Los resultados suenan en el reproductor de la app, pero no tienen lugar ni estilo: no
  // aparecen en el globo. Las carátulas vienen de Google (i.ytimg.com): se muestran recién después del
  // permiso para YouTube; antes, un recuadro vacío.
  // Cada texto se pide una sola vez por visita (y el servidor guarda la respuesta un día): la cuota
  // diaria de YouTube alcanza para pocas búsquedas.
  const ytCache = new Map();
  // si el servidor frenó por el límite de búsquedas, no se vuelve a pedir hasta que pase el plazo
  let ytHold = { until: 0, error: "" };
  function ytFetch(q) {
    const k = norm(q);
    if (!ytCache.has(k) && Date.now() < ytHold.until) return Promise.resolve({ error: ytHold.error });
    if (!ytCache.has(k))
      ytCache.set(
        k,
        searchSongs({ q })
          .then((songs) => ({
            items: songs
              .filter((x) => /^[\w-]{11}$/.test(x.id) && !app.BLOCK.has(x.id) && !app.BAD.has(x.id))
              .map((x) => ({
                yt: x.id,
                t: x.title,
                ch: x.artist,
                al: x.album,
                y: x.year,
                ya: x.yearApprox,
                of: x.official,
                dur: x.duration,
              })),
          }))
          .catch((e) => {
            ytCache.delete(k);
            if (e.retry) ytHold = { until: Date.now() + e.retry * 1000, error: e.message };
            return { error: e instanceof TypeError ? "No se pudo conectar. Revisa tu conexión." : e.message };
          }),
      );
    return ytCache.get(k);
  }
  // los resultados de YouTube se vuelven fichas sin lugar ni estilo, para el reproductor
  const regLive = (items) =>
    items.map((x) => {
      const id = "yt:" + x.yt;
      app.LIVE.set(id, {
        id,
        live: true,
        yt: x.yt,
        obra: x.t,
        song: x.t,
        art: x.ch,
        al: x.al,
        year: x.y,
        dur: x.dur,
        city: null,
        gen: -1,
        sub: "",
      });
      return id;
    });
  const ytSub = (x) =>
    `${esc(x.ch)}${x.al && x.al !== x.t ? " · " + esc(x.al) : ""}${x.of ? " · Oficial" : ""}${x.y ? " · " + (x.ya ? "c. " : "") + x.y : ""}`;
  // carátula (miniatura del video): con permiso para YouTube se carga; sin permiso, data-cover espera
  const coverHTML = (x, cls) => {
    const u = `https://i.ytimg.com/vi/${x.yt}/mqdefault.jpg`;
    return `<img class="${cls} flex-none rounded-sm bg-edge object-cover" alt="" loading="lazy" decoding="async" data-cover="${u}"${store.get(app.YT_OK, 0) ? ` src="${u}"` : ""}>`;
  };
  function showCovers() {
    document.querySelectorAll("img[data-cover]:not([src])").forEach((i) => (i.src = i.dataset.cover));
    document.querySelectorAll(".ytCovers").forEach((b) => b.remove());
  }
  let liveReq = 0;
  // × del panel de la búsqueda (explicación o resultados de YouTube): siempre arriba a la derecha
  const LEARN_X = `<button class="xbtn sm float-right ml-2" type="button" data-learn-x aria-label="Cerrar la búsqueda">×</button>`;
  $("learn").addEventListener("click", (e) => {
    if (e.target.closest("[data-learn-x]")) $("learn").hidden = true;
  });
  // Respaldo del buscador (src/lib/fallback.js): hasta max artistas y canciones de la biblioteca que
  // calzan con lo escrito o con alguna de sus palabras. Cada uno con su acción para pickLib.
  function libraryNear(raw, max = 5) {
    const t = norm(raw);
    const out = [];
    const seen = new Set();
    for (const { d, c } of looseFind(t, artIndex(), (a) => a.n, { max, weight: (a) => a.c })) {
      seen.add(normA(d.art));
      out.push({
        it: { k: "a", id: d.id },
        c: GEN[d.gen].c,
        name: d.art,
        title: d.art,
        sub: `${d.sub}, ${CITIES[d.city][0]} · ${c} ${c === 1 ? "ficha" : "fichas"}`,
      });
    }
    if (app.ARTS)
      for (const a of looseFind(t, app.ARTS, (x) => x[1], { max: max * 2 })) {
        if (out.length >= max) break;
        if (seen.has(normA(a[0]))) continue;
        seen.add(normA(a[0]));
        const g = app.genOfArt(a);
        out.push({ it: { k: "ag", v: a[0], g }, c: GEN[g].c, name: a[0], title: a[0], sub: `En ${GEN[g].n}` });
      }
    for (const d of looseFind(t, app.DATA, soN, { max: 3, fuzzy: false })) {
      if (out.length >= max) break;
      if (seen.has(normA(d.art))) continue;
      out.push({
        it: { k: "a", id: d.id },
        c: GEN[d.gen].c,
        name: d.art,
        title: d.song || d.obra,
        sub: `${d.art}${d.year ? ", " + d.year : ""}`,
      });
    }
    return out;
  }
  const nearHTML = (list) =>
    list.length
      ? `<p class="mt-3 mb-0 font-bold">En la biblioteca del mapa</p><p class="mt-0 text-[13px] text-dim">Lo más parecido a lo que buscaste, con su lugar y su estilo.</p><ul class="m-0 list-none p-0">${list
          .map(
            (x, i) =>
              `<li><button class="flex w-full min-w-0 cursor-pointer items-center gap-2.5 rounded-md border-0 bg-transparent px-1 py-1.5 text-left hover:bg-deep" type="button" data-near="${i}"><span class="av" style="--c:${x.c}">${esc(ini(x.name))}</span><span class="min-w-0"><span class="block truncate font-bold">${esc(x.title)}</span><span class="block truncate text-[13px] text-dim">${esc(x.sub)}</span></span></button></li>`,
          )
          .join("")}</ul>`
      : "";
  function liveSearch(raw) {
    const q = raw.trim();
    if (q.length < 2) return;
    const n = ++liveReq;
    const box = $("learn");
    box.innerHTML = `${LEARN_X}<p class="font-bold" aria-live="polite">No está en el mapa: buscando «${esc(q)}» en YouTube…</p>`;
    box.hidden = false;
    // sin YouTube (límite, caída, sin conexión) o sin resultados: lo más parecido de la biblioteca
    const fail = (msg) => {
      if (n !== liveReq) return;
      const draw = () => {
        const near = libraryNear(q);
        box.innerHTML = `${LEARN_X}<p class="font-bold">${esc(msg)}</p>${nearHTML(near)}<p class="mt-2"><a href="https://www.youtube.com/results?search_query=${encodeURIComponent(q)}" target="_blank" rel="noopener">Buscar «${esc(q)}» en YouTube</a></p>`;
        box.querySelectorAll("[data-near]").forEach((el) => (el.onclick = () => pickLib(near[+el.dataset.near].it)));
      };
      draw();
      // los artistas de toda la biblioteca llegan la primera vez que se usa el buscador
      if (!app.ARTS) app.loadArtists().then(() => n === liveReq && !box.hidden && draw());
    };
    ytFetch(q).then(({ items, error }) => {
      if (n !== liveReq) return;
      if (error) return fail(error);
      if (!items.length) return fail(`YouTube no encontró música que se pueda escuchar aquí para «${q}».`);
      const ids = regLive(items);
      box.innerHTML =
        LEARN_X +
        `<p class="font-bold">En YouTube Music: ${items.length} ${items.length === 1 ? "resultado" : "resultados"} para «${esc(q)}»</p>` +
        `<p class="text-[13px] text-dim">No están en el mapa: no sabemos su lugar ni su estilo. Primero van las del artista o su sello. «30 s» escucha un tramo cerca del coro.${store.get(app.YT_OK, 0) ? "" : `<span class="ytCovers"> <button class="linkbtn" type="button">Mostrar carátulas</button> (se cargan desde YouTube)</span>`}</p>` +
        `<ol class="m-0 mt-2 list-none p-0">${items
          .map(
            (x, i) =>
              `<li class="flex items-center gap-1.5"><button class="lv flex min-w-0 flex-1 cursor-pointer items-center gap-2.5 rounded-md border-0 bg-transparent px-1 py-1.5 text-left hover:bg-deep aria-[current=true]:bg-deep" type="button" data-id="${ids[i]}" aria-label="Escuchar ${esc(x.t)}, de ${esc(x.ch)}">${coverHTML(x, "size-12")}<span class="min-w-0"><span class="block truncate font-bold">${esc(x.t)}</span><span class="block truncate text-[13px] text-dim">${ytSub(x)}</span></span></button><button class="lvp min-h-9 flex-none cursor-pointer rounded-md border border-edge bg-deep px-2.5 font-mono text-[12px] font-semibold hover:border-neon" type="button" data-id="${ids[i]}" aria-label="Escuchar 30 segundos de ${esc(x.t)}">30 s</button></li>`,
          )
          .join("")}</ol>` +
        `<button class="linkbtn mt-1" type="button" id="undoQ">Cerrar</button>`;
      box.querySelectorAll(".lv").forEach((el) => (el.onclick = () => app.playQueue(ids, el.dataset.id)));
      box.querySelectorAll(".lvp").forEach((el) => (el.onclick = () => app.playPreview(el.dataset.id)));
      box
        .querySelectorAll(".ytCovers button")
        .forEach((el) => (el.onclick = () => app.askYouTube().then((ok) => ok && showCovers())));
      $("undoQ").onclick = () => (box.hidden = true);
      app.markList();
    });
  }
  let sugItems = [],
    sugI = -1;
  const TIPS = [
    "rock de Concepción",
    "cumbia años 70",
    "bossa nova",
    "Violeta Parra",
    "hip hop chileno",
    "k-pop",
    "jazz",
    "reggaetón",
    "música de Lagos",
    "años 80 Argentina",
  ];
  // Clases de Tailwind de las sugerencias: títulos de grupo y punto de color (--c) de estilos y lugares.
  // opt (components.css) es también el enganche del teclado y los clics.
  const SW = {
    h: "mx-4 mt-2 mb-1 text-[12.5px] font-bold text-dim",
    dot: "mx-[11px] size-3.5 flex-none rounded-full bg-(--c)",
  };
  // texto con lo escrito resaltado (para las sugerencias)
  const hl = (text, t) => {
    const r = span(text, t);
    if (!r) return esc(text);
    return `${esc(text.slice(0, r[0]))}<mark class="bg-transparent text-neon-ink">${esc(text.slice(r[0], r[1]))}</mark>${esc(text.slice(r[1]))}`;
  };
  // una fila de la lista de sugerencias; lead es el círculo o el punto de color de la izquierda
  const optHTML = (lead, title, sub) =>
    `<button class="opt" role="option" type="button" data-i="${sugItems.length - 1}">${lead}<span class="min-w-0"><span class="block truncate font-bold">${title}</span>${sub ? `<span class="block truncate text-[13px] text-dim">${sub}</span>` : ""}</span></button>`;
  const dotHTML = (c) => `<span class="${SW.dot}" style="--c:${c}"></span>`;
  // resultados de YouTube dentro de las sugerencias, si el texto no cambió mientras tanto
  let ytT = 0;
  function ytAuto(raw) {
    ytFetch(raw).then(({ items, error }) => {
      const box = $("ytAuto");
      if (!box || $("q").value !== raw) return;
      if (error || !items.length) {
        let h = `<p class="mx-4 mt-0 mb-2 text-[13.5px] text-dim">${esc(error || "YouTube no encontró música que se pueda escuchar aquí.")}</p>`;
        const near = libraryNear(raw, 4);
        if (near.length) h += `<h5 class="${SW.h}">En la biblioteca del mapa</h5>`;
        near.forEach((x) => {
          sugItems.push(x.it);
          h += optHTML(`<span class="av" style="--c:${x.c}">${esc(ini(x.name))}</span>`, esc(x.title), esc(x.sub));
        });
        box.innerHTML = h;
        return;
      }
      const ids = regLive(items);
      let h = "";
      items.slice(0, 6).forEach((x, i) => {
        sugItems.push({ k: "lv", id: ids[i], ids });
        h += optHTML(coverHTML(x, "mx-[3px] size-8"), hl(x.t, norm(raw)), ytSub(x));
      });
      if (items.length > 6) {
        sugItems.push({ k: "yt" });
        h += optHTML(
          dotHTML("var(--color-edge-hi)"),
          `Ver los ${items.length} resultados`,
          "No están en el mapa: no sabemos su lugar ni su estilo",
        );
      }
      box.innerHTML = h;
    });
  }
  function showSug() {
    clearTimeout(ytT);
    const raw = $("q").value,
      t = norm(raw);
    sugItems = [];
    let h = "";
    if (!t) {
      if (recent.length) {
        h += `<div class="flex items-baseline justify-between pr-4"><h5 class="${SW.h}">Búsquedas recientes</h5><button class="linkbtn text-[12.5px]" type="button" id="recentClr">Borrar</button></div>`;
        recent.forEach((r) => {
          sugItems.push({ k: "r", v: r });
          h += optHTML(dotHTML("var(--color-edge-hi)"), esc(r), "");
        });
      }
      h += `<h5 class="${SW.h}">Prueba buscar</h5><div class="flex flex-wrap gap-1.5 px-4 pt-1 pb-2">${TIPS.map((x) => `<button class="min-h-[34px] cursor-pointer rounded-md border border-edge bg-deep px-3 text-[13.5px] hover:border-neon" type="button" data-tip="${esc(x)}">${esc(x)}</button>`).join("")}</div>`;
      if (!recent.length)
        h += `<h5 class="${SW.h}">Cómo funciona</h5><p class="mx-4 mt-0 mb-2 text-[13.5px] text-dim">Combina artista, estilo, lugar y época en una sola frase. No importan las tildes ni un error de tipeo. Atajo: tecla /.</p>`;
    } else {
      // artistas: primero los ya descargados (con sus fichas), luego los de toda la biblioteca
      // lo parecido (errores de tipeo) solo si nada calza de verdad en ningún grupo
      const exact = (l, key) =>
        l.some((x) => {
          const v = score(t, key(x));
          return v >= 0 && v < 4;
        });
      const fz = !(
        exact(artIndex(), (a) => a.n) ||
        exact(styleList(), (x) => x.n) ||
        (app.ARTS && t.length > 1 && exact(app.ARTS, (a) => a[1]))
      );
      const arts = rank(t, artIndex(), (a) => a.n, { max: 5, weight: (a) => a.c, fuzzy: fz });
      const seen = new Set(arts.map((a) => normA(a.d.art)));
      const other = [];
      if (app.ARTS && t.length > 1 && arts.length < 5) {
        const pick = (fuzzy) =>
          rank(t, app.ARTS, (a) => a[1], { max: 10, fuzzy }).filter((a) => !seen.has(normA(a[0])));
        const more = pick(fz);
        for (const a of more) {
          if (other.length + arts.length >= 5) break;
          seen.add(normA(a[0]));
          other.push(a);
        }
      }
      // canciones y discos por su título
      const songs =
        t.length >= 3
          ? rank(t, app.DATA, soN, { max: 3, fuzzy: false }).filter(
              (d) => !seen.has(normA(d.art)) || score(t, soN(d)) <= 1,
            )
          : [];
      const sty = rank(t, styleList(), (x) => x.n, { max: 4, weight: (x) => x.g || 0, fuzzy: fz });
      const cityN = d3.rollup(
        app.DATA,
        (v) => v.length,
        (d) => d.city,
      );
      const pls = rank(t, Object.entries(CITIES), ([, c]) => norm(c[0] + " " + c[1]), {
        max: 3,
        weight: ([k]) => cityN.get(k) || 0,
        fuzzy: fz,
      });
      // la búsqueda combinada, con lo que se entendería
      const bits = qBits(parseQ(raw));
      sugItems.push({ k: "q" });
      h += optHTML(
        dotHTML("var(--color-neon)"),
        `Buscar «${esc(raw)}»`,
        bits.length ? `Entendí: ${esc(bits.join(" · "))}` : "Combina artista, estilo, lugar y época",
      );
      if (arts.length || other.length) h += `<h5 class="${SW.h}">Artistas</h5>`;
      arts.forEach(({ d, c }) => {
        sugItems.push({ k: "a", id: d.id });
        h += optHTML(
          `<span class="av" style="--c:${GEN[d.gen].c}">${esc(ini(d.art))}</span>`,
          hl(d.art, t),
          `${esc(d.sub)}, ${esc(CITIES[d.city][0])} · ${c} ${c === 1 ? "ficha" : "fichas"}`,
        );
      });
      other.forEach((a) => {
        const g = app.genOfArt(a);
        sugItems.push({ k: "ag", v: a[0], g });
        h += optHTML(
          `<span class="av" style="--c:${GEN[g].c}">${esc(ini(a[0]))}</span>`,
          hl(a[0], t),
          `En ${esc(GEN[g].n)}`,
        );
      });
      if (songs.length) {
        h += `<h5 class="${SW.h}">Canciones y discos</h5>`;
        songs.forEach((d) => {
          sugItems.push({ k: "a", id: d.id });
          h += optHTML(
            `<span class="av" style="--c:${GEN[d.gen].c}">${esc(ini(d.art))}</span>`,
            hl(d.song || d.obra, t),
            `${esc(d.art)}${d.year ? ", " + d.year : ""}`,
          );
        });
      }
      if (sty.length) {
        h += `<h5 class="${SW.h}">Estilos</h5>`;
        sty.forEach((x) => {
          sugItems.push({ k: "s", v: x.s });
          h += optHTML(dotHTML(GEN[x.i].c), hl(x.s, t), esc(DESC[x.s] || (x.g ? "Género" : "")));
        });
      }
      if (pls.length) {
        h += `<h5 class="${SW.h}">Lugares</h5>`;
        pls.forEach(([k, c]) => {
          const n = cityN.get(k) || 0;
          sugItems.push({ k: "c", v: k });
          h += optHTML(dotHTML("var(--color-neon)"), hl(c[0], t), `${esc(c[1])}, ${n} ${n === 1 ? "ficha" : "fichas"}`);
        });
      }
      if (sugItems.length === 1 && t.length >= 3) {
        // nada en la biblioteca: tras una pausa al escribir, se busca solo en YouTube
        h += `<h5 class="${SW.h}">En YouTube</h5><div id="ytAuto"><p class="mx-4 mt-0 mb-2 text-[13.5px] text-dim" aria-live="polite">No está en el mapa. Buscando en YouTube…</p></div>`;
        ytT = setTimeout(() => ytAuto(raw), 450);
      } else if (t.length > 1) {
        sugItems.push({ k: "yt" });
        h += optHTML(dotHTML("#ff3b3b"), `Buscar «${esc(raw)}» en YouTube`, "Para canciones que no están en el mapa");
      }
    }
    $("sug").innerHTML = h;
    $("sug").hidden = false;
    $("q").setAttribute("aria-expanded", "true");
    sugI = -1;
    if ($("recentClr"))
      $("recentClr").onclick = () => {
        recent = [];
        store.set("gm-recent", recent);
        showSug();
      };
  }
  const hideSug = () => {
    clearTimeout(ytT);
    $("sug").hidden = true;
    $("q").setAttribute("aria-expanded", "false");
  };
  const pickSug = (i) => {
    const it = sugItems[i];
    hideSug();
    if (!it) return;
    if (it.k === "q") applyQ($("q").value);
    else if (it.k === "r") {
      $("q").value = it.v;
      applyQ(it.v);
    } else if (it.k === "yt") liveSearch($("q").value);
    else if (it.k === "lv") {
      remember($("q").value);
      app.playQueue(it.ids, it.id);
      app.markList();
    } else if (it.k === "a" || it.k === "ag") {
      pickLib(it);
    } else if (it.k === "s") {
      $("q").value = it.v;
      applyQ(it.v);
    } else if (it.k === "c") {
      $("q").value = CITIES[it.v][0];
      applyQ(CITIES[it.v][0]);
    }
  };
  // abre un artista o una canción de la biblioteca (sugerencias y respaldo del buscador)
  function pickLib(it) {
    $("learn").hidden = true;
    if (it.k === "a") {
      const d = app.DATA.find((x) => x.id === it.id);
      if (!d) return;
      $("q").value = d.art;
      remember(d.art);
      app.goGenre(d.gen);
      app.openCard(d.id);
    } else {
      $("q").value = it.v;
      remember(it.v);
      app.goGenre(it.g);
      app.ensureGenre(it.g).then(() => applyQ(it.v));
    }
  }
  $("q").addEventListener("focus", showSug);
  // la lista de artistas de toda la biblioteca se descarga recién cuando se escribe
  // se espera una pausa corta al escribir para no recalcular con cada letra
  let sugT = 0;
  $("q").addEventListener("input", () => {
    // la lista que se ve ya no corresponde al texto: Enter no debe elegir una fila vieja
    sugI = -1;
    clearTimeout(sugT);
    sugT = setTimeout(showSug, 70);
    if ($("q").value.trim().length > 1) app.loadArtists();
  });
  // tecla / para ir al buscador desde cualquier parte (salvo mientras se escribe en otro campo)
  document.addEventListener("keydown", (e) => {
    if (e.key !== "/" || e.ctrlKey || e.metaKey || e.altKey) return;
    const a = document.activeElement;
    if (a && (a.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName))) return;
    e.preventDefault();
    $("q").focus();
    $("q").select();
  });
  $("q").addEventListener("keydown", (e) => {
    const opts = [...$("sug").querySelectorAll(".opt")];
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!opts.length) return;
      sugI = (sugI + (e.key === "ArrowDown" ? 1 : -1) + opts.length) % opts.length;
      opts.forEach((o, j) => o.setAttribute("aria-selected", j === sugI));
      opts[sugI].scrollIntoView({ block: "nearest" });
    } else if (e.key === "Enter") {
      e.preventDefault();
      clearTimeout(sugT);
      if (sugI >= 0) pickSug(+opts[sugI].dataset.i);
      else if ($("q").value.trim()) {
        hideSug();
        applyQ($("q").value);
      }
    } else if (e.key === "Escape" && !$("sug").hidden) {
      hideSug();
      e.preventDefault(); // ya se usó: no cierra además otra vista
    }
  });
  $("sug").addEventListener("mousedown", (e) => e.preventDefault());
  $("sug").addEventListener("click", (e) => {
    const tip = e.target.closest("[data-tip]");
    if (tip) {
      $("q").value = tip.dataset.tip;
      hideSug();
      applyQ(tip.dataset.tip);
      return;
    }
    const o = e.target.closest(".opt");
    if (o) pickSug(+o.dataset.i);
  });
  $("q").addEventListener("blur", () => setTimeout(hideSug, 150));
  // main.js la llama cuando cambian los datos: subgéneros y ciudades para entender las búsquedas
  function refreshVocab() {
    subsByLen = subsByLength(GEN);
    cityByLen = Object.entries(CITIES)
      .filter(([k, c]) => c[0] !== c[1] && !k.startsWith("ind-"))
      .sort((a, b) => (b[0][0] !== "p") - (a[0][0] !== "p") || b[1][0].length - a[1][0].length);
  }
  return { applyQ, hideSug, showSug, showCovers, typoOk, refreshVocab };
}
