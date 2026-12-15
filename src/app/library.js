// La biblioteca mundial: índice, géneros por partes, artistas y cambio de género.
import { GEN } from "../data/genres.js";
import { ACT_A3, CITIES, NUM2ES } from "../data/places.js";
import { COLS, checkVersion, decodeArtists, decodeGenre } from "../lib/format.js";
import { rank } from "../lib/rank.js";
import { isNotMusic } from "../lib/subgenres.js";
import { fmtN, norm, normA } from "../lib/util.js";

const $ = (id) => document.getElementById(id);

export function setupLibrary(app) {
  /* biblioteca mundial: la arma cada semana .github/workflows/data.yml y cada publicación la descarga (scripts/fetch-data.mjs) */
  let SUBIDX = new Map();
  function refreshIndexes() {
    SUBIDX = new Map();
    for (const d of app.DATA) {
      for (const k of [d.sub, "#" + d.gen]) {
        if (!SUBIDX.has(k)) SUBIDX.set(k, []);
        SUBIDX.get(k).push(d);
      }
    }
    app.refreshVocab();
  }
  // Al abrir se descarga solo data/index.json (países y conteos). Cada género se descarga al elegirlo
  // (data/g/<n>.json) y se suma a lo ya descargado. Los archivos los escribe scripts/lib/write-data.mjs.
  const getJSON = (u) =>
    fetch(u).then((r) => {
      if (!r.ok) throw new Error(r.status);
      return r.json();
    });
  let pillT = 0;
  const pill = (txt, ms) => {
    clearTimeout(pillT);
    $("loadTxt").textContent = txt;
    $("loadPill").hidden = false;
    if (ms) pillT = setTimeout(() => ($("loadPill").hidden = true), ms);
  };
  const indexP = getJSON("data/index.json")
    .then((ix) => {
      app.INDEX = checkVersion(ix, "índice");
      const K = COLS.country;
      for (const c of ix.countries) {
        const n = c[K.name],
          a3 = c[K.a3],
          num = c[K.num];
        if (num) NUM2ES[num] = n;
        if (a3 && !ACT_A3[n]) ACT_A3[n] = a3;
      }
      app.drawStats();
      if ($("start").open) app.drawStart();
      if (!app.GLOAD.size || app.LOADED.size)
        pill(`Biblioteca mundial: ${fmtN(app.worldTotal())} temas de ${ix.countries.length} países`, 6000);
      return ix;
    })
    .catch(() => {
      pill("Por ahora suenan las 75 canciones curadas: la biblioteca mundial no respondió.", 9000);
      return null;
    });
  // Las demás partes del género (data/g/<n>-<i>.json) llegan después, de a una, sin hacer esperar:
  // la primera ya se puede escuchar mientras tanto.
  async function loadParts(g, n, ix) {
    for (let i = 1; i < n; i++) {
      let w;
      try {
        w = await getJSON(`data/g/${g}-${i}.json`);
      } catch {
        return;
      }
      mergeGenre(g, w, ix, i);
    }
    if (n > 1) pill(`${GEN[g].n}: ${fmtN(app.WORLDG[g].length)} temas de la biblioteca mundial`, 4000);
  }
  function ensureGenre(g) {
    if (g < 0) return Promise.resolve();
    if (app.GLOAD.has(g)) return app.GLOAD.get(g);
    pill(`Cargando ${GEN[g].n}…`);
    const p = Promise.all([indexP, getJSON(`data/g/${g}.json`)])
      .then(([ix, w]) => {
        if (!ix) throw new Error("sin índice");
        mergeGenre(g, w, ix);
        pill(`${GEN[g].n}: ${fmtN(app.WORLDG[g].length)} temas de la biblioteca mundial`, 4000);
        loadParts(g, w.parts || 1, ix);
      })
      .catch(() => pill(`No pudimos cargar ${GEN[g].n}: por ahora suenan solo las fichas curadas.`, 9000))
      .finally(() => app.LOADED.add(g));
    app.GLOAD.set(g, p);
    return p;
  }
  // Las columnas del archivo las lee src/lib/format.js (decodeGenre); aquí solo se arman las fichas de la app.
  function mergeGenre(g, w, ix, part = 0) {
    const lib = decodeGenre(w, ix.countries);
    // cada lugar guarda su índice global: la clave es la misma en todos los géneros
    // 5.º dato: 1 si el lugar es el país entero (Wikidata no tiene la ciudad del artista)
    for (const p of lib.places) CITIES[p.key] = [p.name, p.country, p.lat, p.lon, p.whole ? 1 : 0];
    const have = new Set(app.DATA.map((d) => d.yt).filter(Boolean)),
      subOf = (s) => (s !== null && !isNotMusic(s) ? s : GEN[g].n),
      out = [];
    for (const x of lib.songs) {
      if (have.has(x.yt)) {
        if (x.qid) app.CURWD.set(x.yt, x.qid);
        continue;
      }
      // las canciones de MusicBrainz no tienen código de Wikidata: su clave es el video
      out.push({
        id: x.qid || "y" + x.yt,
        art: x.art,
        obra: x.title,
        song: x.title,
        year: x.year,
        city: x.place,
        gen: g,
        sub: subOf(x.sub),
        esc: "",
        yt: x.yt,
        wd: x.qid || undefined,
        mb: !x.qid,
      });
    }
    for (const x of lib.albums)
      out.push({
        id: "a" + x.qid,
        art: x.art,
        obra: x.title,
        song: x.title,
        year: x.year,
        city: x.place,
        gen: g,
        sub: subOf(x.sub),
        esc: "",
        pl: x.pl,
        wd: x.qid,
      });
    for (const x of lib.chans) {
      out.push({
        id: "c" + (x.qid || x.ch),
        art: x.art,
        obra: x.art,
        song: x.art,
        year: 0,
        city: x.place,
        gen: g,
        sub: subOf(x.sub),
        esc: "",
        ch: x.ch,
        wd: x.qid || undefined,
        mb: !x.qid,
      });
      app.CHBY.set(normA(x.art), x.ch);
    }
    if (lib.subRoot) for (const [s, r] of lib.subRoot) app.SUBROOT.set(s, r);
    app.WORLDG[g] = part ? app.WORLDG[g].concat(out) : out;
    app.WORLD = app.WORLDG.flat();
    app.build();
    // los subgéneros más usados del género (en su primera parte) se suman al vocabulario del buscador
    if (!part) {
      const cnt = new Map();
      for (const d of out) if (d.sub !== GEN[g].n) cnt.set(d.sub, (cnt.get(d.sub) || 0) + 1);
      const mine = [...cnt]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 14)
        .map(([k]) => k);
      GEN[g].s = [...new Set([...GEN[g].s, ...mine])];
    }
    refreshIndexes();
    app.fillCountries();
    app.drawStats();
    app.render();
    if ($("start").open) app.drawStart();
  }
  // artistas de toda la biblioteca, para el buscador: se descarga la primera vez que se usa
  let artsP = null;
  function loadArtists() {
    if (!artsP)
      artsP = getJSON("data/artists.json")
        .then((j) => {
          app.ARTS = decodeArtists(j).map((a) => [a.name, norm(a.name), a.bits, a.main]);
          // si las sugerencias están abiertas, se actualizan con los artistas de toda la biblioteca
          // (si ya se buscó con Enter, no se vuelven a abrir)
          if (document.activeElement === $("q") && $("q").value && !$("sug").hidden) app.showSug();
        })
        .catch(() => (artsP = null));
    return artsP;
  }
  // género de un artista: el elegido si el artista está en él; si no, donde tiene más fichas
  const genOfArt = (a) => (app.state.gen >= 0 && a[2] & (1 << app.state.gen) ? app.state.gen : (a[3] ?? 0));
  const findArtist = (t) => {
    if (!app.ARTS || t.length < 3) return null;
    const a = rank(t, app.ARTS, (x) => x[1], { max: 1, fuzzy: app.typoOk(t) })[0];
    return a ? { name: a[0], g: genOfArt(a) } : null;
  };
  // cambia de género sin abrir la pantalla de inicio (búsqueda, sugerencias)
  function goGenre(g) {
    if (g === app.state.gen) return;
    app.stopAll();
    app.state.gen = g;
    app.state.sub = "";
    app.state.allSubs = false;
    app.state.focus = "";
    app.syncUrl(true);
    app.showList();
    app.render();
  }
  // SUBIDX se rehace con cada género: se lee siempre por el getter
  return {
    ensureGenre,
    findArtist,
    genOfArt,
    goGenre,
    loadArtists,
    refreshIndexes,
    get SUBIDX() {
      return SUBIDX;
    },
  };
}
