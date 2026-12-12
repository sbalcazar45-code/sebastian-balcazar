// Construye data/world.json (la biblioteca completa, fuera del sitio) y public/data/ (la app): canciones de todo el mundo con video de YouTube,
// tomadas de Wikidata (CC0). Corre una vez por semana en GitHub Actions (.github/workflows/data.yml),
// o como respaldo de scripts/fetch-data.mjs. Si Wikidata falla, falla sin tocar la versión publicada.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { writeLibrary } from "./lib/write-data.mjs";
import { validateWorld } from "./lib/world.mjs";
import { isGeneric, isNotMusic } from "../src/lib/subgenres.js";
import { FORMAT_VERSION } from "../src/lib/format.js";
import { dgName, dgVariants } from "./lib/discogs.mjs";

// Contacto para Wikimedia (política de User-Agent): el repositorio de GLOBMUSIC.
const UA = "GLOBMUSIC/0.11 (https://github.com/sbalcazar45-code/sebastian-balcazar) data-build";
const LANG_T = "mul,es,en,pt,fr,it,de,ja,ko,ru";
const LANG_P = "es,en,mul";
const TYPES = ["Q7366", "Q134556", "Q105543609"]; // canción, single, obra musical
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const val = (b, k) => (b[k] ? b[k].value : null);
const qid = (u) => { const m = u && u.match(/^http:\/\/www\.wikidata\.org\/entity\/(Q\d+)$/); return m ? m[1] : null; };
const point = (s) => { const m = s && s.match(/Point\(([-\d.eE]+) ([-\d.eE]+)\)/); return m ? [+(+m[2]).toFixed(3), +(+m[1]).toFixed(3)] : null; };
const isLabelId = (s, id) => !s || s === id || /^Q\d+$/.test(s);

async function sparql(query, tries = 5) {
  for (let i = 1; i <= tries; i++) {
    try {
      const r = await fetch("https://query.wikidata.org/sparql", {
        method: "POST",
        headers: { "User-Agent": UA, Accept: "application/sparql-results+json", "Content-Type": "application/x-www-form-urlencoded" },
        body: "query=" + encodeURIComponent(query),
        // Wikidata corta las consultas a los 60 s; si la conexión queda colgada, se reintenta.
        signal: AbortSignal.timeout(120000),
      });
      if (r.status === 429 || r.status >= 500) throw new Error("HTTP " + r.status);
      if (!r.ok) throw new Error("HTTP " + r.status + " " + (await r.text()).slice(-300));
      return (await r.json()).results.bindings;
    } catch (e) {
      if (i === tries) throw e;
      console.log("  reintento", i, e.message);
      await sleep(3000 * i);
    }
  }
}
async function pool(items, n, fn) {
  const out = []; let k = 0;
  await Promise.all(Array.from({ length: n }, async () => { while (k < items.length) { const i = k++; out[i] = await fn(items[i], i); } }));
  return out;
}

const t0 = Date.now();
// Grabaciones y canales de MusicBrainz (CC0), sacados del volcado por scripts/mb-extract.mjs.
// Si el archivo no está, la biblioteca sale solo de Wikidata.
const MB_FILE = process.env.MB_FILE || "data-src/mb.json";
const MB = existsSync(MB_FILE) ? JSON.parse(readFileSync(MB_FILE, "utf8")) : null;
console.log(MB ? `MusicBrainz: ${MB.recs.length} grabaciones, ${MB.chans.length} canales` : "sin MusicBrainz (" + MB_FILE + ")");
// Géneros de Discogs (CC0) de los artistas de MusicBrainz, sacados por scripts/dg-extract.mjs.
// Solo se usan cuando Wikidata no sabe el género del artista. Si el archivo no está, no se usan.
const DG_FILE = process.env.DG_FILE || "data-src/dg.json";
const DG = MB && existsSync(DG_FILE) ? JSON.parse(readFileSync(DG_FILE, "utf8")) : null;
console.log(DG ? `Discogs: géneros de ${Object.keys(DG.artists).length} artistas` : "sin Discogs (" + DG_FILE + ")");
// 1. obras con video de YouTube
const songs = new Map();
const parts = TYPES.flatMap((t) => [..."0123456789"].map((d) => [t, d]));
await pool(parts, 3, async ([t, d]) => {
  const rows = await sparql(`SELECT ?s ?sL ?yt ?a ?d ?g ?gL ?o WHERE {
    ?s wdt:P31 wd:${t}; wdt:P1651 ?yt . FILTER(STRENDS(STR(?s), "${d}"))
    OPTIONAL { ?s wdt:P175 ?a } OPTIONAL { ?s wdt:P577 ?d } OPTIONAL { ?s wdt:P495 ?o }
    OPTIONAL { ?s wdt:P136 ?g . ?g rdfs:label ?gL . FILTER(LANG(?gL) = "es" || LANG(?gL) = "en") }
    SERVICE wikibase:label { bd:serviceParam wikibase:language "${LANG_T}". ?s rdfs:label ?sL. } }`);
  for (const b of rows) {
    const id = qid(val(b, "s")), yt = val(b, "yt");
    if (!/^[\w-]{11}$/.test(yt || "")) continue;
    let x = songs.get(id);
    if (!x) songs.set(id, (x = { id, yt, t: val(b, "sL"), a: [], y: null, g: new Map(), o: null }));
    const a = qid(val(b, "a")); if (a && !x.a.includes(a)) x.a.push(a);
    const dd = val(b, "d"); const y = dd ? parseInt(dd.replace(/^\+/, "").slice(0, 4)) : null;
    if (y && y > 1800 && y <= 2030 && (!x.y || y < x.y)) x.y = y;
    const g = qid(val(b, "g")), gl = val(b, "gL");
    if (g && gl) { const prev = x.g.get(g); if (!prev || b.gL["xml:lang"] === "es") x.g.set(g, gl); }
    if (!x.o) x.o = qid(val(b, "o"));
  }
  console.log(`obras ${t} …${d}: ${rows.length} filas (${songs.size} obras)`);
});
for (const [id, x] of songs) if (isLabelId(x.t, id)) songs.delete(id);
console.log("obras con título:", songs.size);

// 1b. discos completos con lista oficial de YouTube
const albums = new Map();
await pool([..."0123456789"], 3, async (d) => {
  const rows = await sparql(`SELECT ?s ?sL ?pl ?a ?d ?g ?gL WHERE {
    ?s wdt:P31 wd:Q482994; wdt:P4300 ?pl . FILTER(STRENDS(STR(?s), "${d}"))
    OPTIONAL { ?s wdt:P175 ?a } OPTIONAL { ?s wdt:P577 ?d }
    OPTIONAL { ?s wdt:P136 ?g . ?g rdfs:label ?gL . FILTER(LANG(?gL) = "es" || LANG(?gL) = "en") }
    SERVICE wikibase:label { bd:serviceParam wikibase:language "${LANG_T}". ?s rdfs:label ?sL. } }`);
  for (const b of rows) {
    const id = qid(val(b, "s")), pl = val(b, "pl");
    if (!/^(PL|OLAK5uy_)[\w-]{10,}$/.test(pl || "")) continue;
    let x = albums.get(id);
    if (!x) albums.set(id, (x = { id, pl, t: val(b, "sL"), a: [], y: null, g: new Map() }));
    const a = qid(val(b, "a")); if (a && !x.a.includes(a)) x.a.push(a);
    const dd = val(b, "d"); const y = dd ? parseInt(dd.replace(/^\+/, "").slice(0, 4)) : null;
    if (y && y > 1800 && y <= 2030 && (!x.y || y < x.y)) x.y = y;
    const g = qid(val(b, "g")), gl = val(b, "gL");
    if (g && gl) { const prev = x.g.get(g); if (!prev || b.gL["xml:lang"] === "es") x.g.set(g, gl); }
  }
});
for (const [id, x] of albums) if (isLabelId(x.t, id)) albums.delete(id);
console.log("discos con lista de YouTube:", albums.size);

// 1c. canales oficiales de artistas y bandas
const chans = new Map();
const GROUPS = "wd:Q215380 wd:Q5741069 wd:Q2088357 wd:Q9212979";
const OCC = "wd:Q177220 wd:Q639669 wd:Q488205 wd:Q2252262 wd:Q36834 wd:Q855091 wd:Q130857 wd:Q753110 wd:Q1415090";
const chParts = [["t", GROUPS, "wdt:P31"], ["o", OCC, "wdt:P106"]].flatMap(([k, vals, prop]) => [..."0123456789"].map((d) => [vals, prop, d]));
await pool(chParts, 3, async ([vals, prop, d]) => {
  const rows = await sparql(`SELECT DISTINCT ?a ?ch WHERE { VALUES ?v { ${vals} } ?a ${prop} ?v; wdt:P2397 ?ch . FILTER(STRENDS(STR(?a), "${d}")) }`);
  for (const b of rows) { const a = qid(val(b, "a")), ch = val(b, "ch"); if (a && /^UC[\w-]{22}$/.test(ch || "") && !chans.has(a)) chans.set(a, ch); }
});
console.log("canales oficiales:", chans.size);

// 2. artistas: lugar, país y género
const mbArtWd = MB ? MB.artists.map((a) => a[1]).filter(Boolean) : [];
const artistIds = [...new Set([...[...songs.values()].map((x) => x.a[0]), ...[...albums.values()].map((x) => x.a[0]), ...chans.keys(), ...mbArtWd].filter(Boolean))];
console.log("artistas a ubicar:", artistIds.length);
const artists = new Map();
const batches = []; for (let i = 0; i < artistIds.length; i += 300) batches.push(artistIds.slice(i, i + 300));
await pool(batches, 3, async (ids, i) => {
  const rows = await sparql(`SELECT ?a ?aL ?f ?fc ?fco ?b ?bc ?bco ?o ?z ?g ?gL WHERE {
    VALUES ?a { ${ids.map((x) => "wd:" + x).join(" ")} }
    OPTIONAL { ?a wdt:P740 ?f . ?f wdt:P625 ?fc . OPTIONAL { ?f wdt:P17 ?fco } }
    OPTIONAL { ?a wdt:P19 ?b . ?b wdt:P625 ?bc . OPTIONAL { ?b wdt:P17 ?bco } }
    OPTIONAL { ?a wdt:P495 ?o } OPTIONAL { ?a wdt:P27 ?z }
    OPTIONAL { ?a wdt:P136 ?g . ?g rdfs:label ?gL . FILTER(LANG(?gL) = "es" || LANG(?gL) = "en") }
    SERVICE wikibase:label { bd:serviceParam wikibase:language "${LANG_T}". ?a rdfs:label ?aL. } }`);
  for (const b of rows) {
    const id = qid(val(b, "a"));
    let x = artists.get(id);
    if (!x) artists.set(id, (x = { n: val(b, "aL"), pl: null, plc: null, plco: null, co: null, g: new Map() }));
    if (!x.pl && val(b, "f")) { x.pl = qid(val(b, "f")); x.plc = point(val(b, "fc")); x.plco = qid(val(b, "fco")); }
    if (!x.pl && val(b, "b")) { x.pl = qid(val(b, "b")); x.plc = point(val(b, "bc")); x.plco = qid(val(b, "bco")); }
    if (!x.co) x.co = qid(val(b, "o")) || qid(val(b, "z"));
    const g = qid(val(b, "g")), gl = val(b, "gL");
    if (g && gl) { const prev = x.g.get(g); if (!prev || b.gL["xml:lang"] === "es") x.g.set(g, gl); }
  }
  if (i % 25 === 0) console.log(`artistas lote ${i + 1}/${batches.length}`);
});

// 2b. género de los discos de MusicBrainz enlazados a Wikidata: se usa para las canciones de MusicBrainz
// cuyo artista no tiene género ni en Wikidata ni en Discogs
const rgG = new Map(); // QID del disco → Map(QID del género → nombre)
if (MB && MB.rgs) {
  const ids = [...new Set(MB.rgs.map((r) => r[0]).filter(Boolean))];
  const rb = []; for (let i = 0; i < ids.length; i += 300) rb.push(ids.slice(i, i + 300));
  await pool(rb, 3, async (ids) => {
    const rows = await sparql(`SELECT ?s ?g ?gL WHERE { VALUES ?s { ${ids.map((x) => "wd:" + x).join(" ")} }
      ?s wdt:P136 ?g . ?g rdfs:label ?gL . FILTER(LANG(?gL) = "es" || LANG(?gL) = "en") }`);
    for (const b of rows) {
      const id = qid(val(b, "s")), g = qid(val(b, "g")), gl = val(b, "gL");
      if (!id || !g || !gl) continue;
      let m = rgG.get(id);
      if (!m) rgG.set(id, (m = new Map()));
      if (!m.has(g) || b.gL["xml:lang"] === "es") m.set(g, gl);
    }
  });
  console.log(`discos de MusicBrainz con género en Wikidata: ${rgG.size} de ${ids.length}`);
}

// 3. nombres de lugares
const placeIds = [...new Set([...artists.values()].map((a) => a.pl).filter(Boolean))];
const placeName = new Map();
const pb = []; for (let i = 0; i < placeIds.length; i += 400) pb.push(placeIds.slice(i, i + 400));
await pool(pb, 3, async (ids) => {
  const rows = await sparql(`SELECT ?p ?pL WHERE { VALUES ?p { ${ids.map((x) => "wd:" + x).join(" ")} }
    SERVICE wikibase:label { bd:serviceParam wikibase:language "${LANG_P}". ?p rdfs:label ?pL. } }`);
  for (const b of rows) placeName.set(qid(val(b, "p")), val(b, "pL"));
});

// 3b. áreas de MusicBrainz con código de Wikidata: coordenadas, nombre y país
const areaInfo = new Map();
if (MB) {
  const used = new Set();
  for (const a of MB.artists) for (let i = a[2]; i >= 0 && !used.has(i); i = MB.areas[i][3]) used.add(i);
  const ids = [...new Set([...used].map((i) => MB.areas[i][2]).filter(Boolean))];
  const ab = []; for (let i = 0; i < ids.length; i += 400) ab.push(ids.slice(i, i + 400));
  await pool(ab, 3, async (ids) => {
    const rows = await sparql(`SELECT ?p ?pL ?c ?co WHERE { VALUES ?p { ${ids.map((x) => "wd:" + x).join(" ")} }
      OPTIONAL { ?p wdt:P625 ?c } OPTIONAL { ?p wdt:P17 ?co }
      SERVICE wikibase:label { bd:serviceParam wikibase:language "${LANG_P}". ?p rdfs:label ?pL. } }`);
    for (const b of rows) {
      const id = qid(val(b, "p")), c = point(val(b, "c"));
      if (!areaInfo.has(id) || (!areaInfo.get(id).c && c)) areaInfo.set(id, { n: val(b, "pL"), c, co: qid(val(b, "co")) });
    }
  });
  console.log("áreas de MusicBrainz ubicadas:", [...areaInfo.values()].filter((a) => a.c).length, "de", ids.length);
}

// 4. países (actuales e históricos con código)
const countryRows = await sparql(`SELECT ?c ?cL ?a3 ?num ?coord WHERE {
  ?c wdt:P298 ?a3 . OPTIONAL { ?c wdt:P299 ?num } OPTIONAL { ?c wdt:P625 ?coord }
  SERVICE wikibase:label { bd:serviceParam wikibase:language "${LANG_P}". ?c rdfs:label ?cL. } }`);
const countryInfo = new Map();
for (const b of countryRows) { const id = qid(val(b, "c")); if (!countryInfo.has(id)) countryInfo.set(id, { n: val(b, "cL"), a3: val(b, "a3"), num: val(b, "num"), c: point(val(b, "coord")) }); }

// 5. familias de estilo
const FAM = ["Folclor y canción", "Rock", "Pop", "Hip hop y urbano", "Funk, soul y afrobeat", "Electrónica", "Cumbia y tropical", "Tango", "Bolero, son y salsa", "Samba y MPB", "Reggae y ska", "Jazz y blues", "Clásica y ópera", "Country", "Otros estilos"];
const norm = (s) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
const RULES = [
  [7, /tango/], [9, /funk carioca|baile funk|samba|bossa|mpb|forro|axe|sertanej|tropicalia|pagode|choro|baiao|frevo/],
  [6, /cumbia|vallenato|merengue|bachata|champeta|porro|chicha|tropical|punta|soca|calypso|zouk|kompa/],
  [8, /salsa|bolero|mambo|cha-cha|chachacha|timba|guaracha|\bson\b|son cubano|guajira|danzon|boogaloo|latin jazz/],
  [10, /reggae|\bska\b|dancehall|\bdub\b|rocksteady|lovers rock/],
  [3, /hip.?hop|\brap\b|trap|grime|drill|reggaet|regueton|urbano|crunk|horrorcore|boom bap/],
  [11, /jazz|blues|swing|bebop|big band|ragtime|boogie-woogie/],
  [12, /classical|clasica|opera|symphon|sinfon|baroque|barroc|chamber|camara|concert|sonata|\baria\b|oratorio|cantata|art song|lied|requiem|motete|motet|mass|misa|zarzuela|operetta|opereta/],
  [13, /country|bluegrass|americana|honky|western swing|outlaw/],
  [2, /dance.?pop|electropop|synth.?pop|teen pop|k-pop|j-pop|kpop|jpop|city pop|cantopop|mandopop|latin pop|pop latino/],
  [1, /metal|punk|rock|grunge|emo\b|hardcore|shoegaze|garage|psicodel|psychedel|surf|britpop|new wave|post-punk|indie|alternativ|beat music|merseybeat/],
  [5, /electr|house|techno|trance|\bedm\b|dance|disco|dubstep|drum and bass|ambient|\bidm\b|eurobeat|hi-nrg|breakbeat|jungle|hardstyle|gabber|vaporwave|synthwave/],
  [4, /funk|soul|r&b|rhythm and blues|\brnb\b|motown|afrobeat|gospel|highlife|quiet storm|doo-wop|new jack/],
  [2, /pop|ballad|balada|schlager|idol|bubblegum|easy listening|vocal music|crooner|exotica/],
  [0, /folk|folclor|folklore|cueca|chacarera|zamba|huayno|flamenco|fado|cancion|chanson|singer-songwriter|cantautor|ranchera|mariachi|corrido|norteno|banda|tradicional|traditional|world|enka|rebetiko|trova|celtic|qawwali|bhangra|carnatic|hindustani|polka|klezmer|nueva cancion|copla|tonada|joropo|bambuco|marinera|vals|carnavalito|morna|mbalax|soukous|rumba|filmi|ghazal|dangdut|kayokyoku|trot|chalga|turbo|manele|sevdah|arabesque|rai\b|gnawa|griot|desert blues|maloya|sega/],
];
const famOf = (label) => { const n = norm(label); for (const [f, re] of RULES) if (re.test(n)) return f; return 14; };

// 5b. jerarquía de géneros de Wikidata (P279, «subclase de»), hasta 5 niveles hacia arriba.
// Sirve para clasificar géneros cuyo nombre no dice la familia («Música Oberkrainer» → folk)
// y para saber de qué rama principal cuelga cada subgénero («Minimal techno» → «Techno»).
const gLabel = new Map(), gLang = new Map();
const setLabel = (q, l, lang) => { if (q && l && !isLabelId(l, q) && (!gLabel.has(q) || (lang === "es" && gLang.get(q) !== "es"))) { gLabel.set(q, l); gLang.set(q, lang); } };
for (const x of [...songs.values(), ...albums.values(), ...artists.values()]) for (const [q, l] of x.g) setLabel(q, l, "es");
for (const m of rgG.values()) for (const [q, l] of m) setLabel(q, l, "es");
// 5a. las etiquetas de Discogs se buscan en Wikidata por su nombre en inglés, para usar el mismo género
// (y su nombre en español y su jerarquía) que las fichas de Wikidata. Las que no aparecen quedan con
// el nombre de Discogs.
const dgQ = new Map(); // etiqueta de Discogs → QID
if (DG) {
  const labels = [...new Set([...Object.values(DG.artists), ...Object.values(DG.masters || {})].flat())];
  const byName = new Map(), orig = new Map(); // nombre en minúsculas → etiquetas de Discogs, y su forma original
  for (const l of labels) { const o = dgName(l), n = o.toLowerCase(); byName.set(n, [...(byName.get(n) || []), l]); if (!orig.has(n)) orig.set(n, o); }
  const names = [...orig.values()], nb = [];
  for (let i = 0; i < names.length; i += 150) nb.push(names.slice(i, i + 150));
  const lit = (n) => JSON.stringify(n) + "@en";
  const base = new Map(); // forma buscada en minúsculas → nombre
  for (const n of names) for (const v of dgVariants(n)) if (!base.has(v.toLowerCase())) base.set(v.toLowerCase(), n.toLowerCase());
  await pool(nb, 3, async (ns) => {
    const vals = [...new Set(ns.flatMap((n) => dgVariants(n).concat(dgVariants(n.toLowerCase()))))].map(lit).join(" ");
    const rows = await sparql(`SELECT ?n ?g ?gL ?k WHERE { VALUES ?n { ${vals} } ?g rdfs:label ?n; wdt:P31/wdt:P279* wd:Q188451 .
      OPTIONAL { ?g rdfs:label ?gL . FILTER(LANG(?gL) = "es") } OPTIONAL { ?g wikibase:sitelinks ?k } }`);
    const best = new Map(); // nombre → [QID, enlaces a Wikipedia]
    for (const b of rows) {
      const n = base.get(val(b, "n").toLowerCase()), g = qid(val(b, "g")), k = +(val(b, "k") || 0);
      if (!g || !n) continue;
      setLabel(g, b.gL ? b.gL.value : val(b, "n"), b.gL ? "es" : "en");
      if (!best.has(n) || k > best.get(n)[1]) best.set(n, [g, k]);
    }
    for (const [n, [g]] of best) for (const l of byName.get(n) || []) dgQ.set(l, g);
  });
  console.log(`etiquetas de Discogs en Wikidata: ${dgQ.size} de ${labels.length}`);
}
const usedGenre = new Set(gLabel.keys()); // géneros que alguna canción, disco o artista usa directamente
const gParents = new Map();
let frontier = [...gLabel.keys()];
for (let depth = 0; depth < 5 && frontier.length; depth++) {
  const gb = []; for (let i = 0; i < frontier.length; i += 300) gb.push(frontier.slice(i, i + 300));
  for (const q of frontier) gParents.set(q, []);
  await pool(gb, 3, async (ids) => {
    const rows = await sparql(`SELECT ?g ?p ?pL WHERE { VALUES ?g { ${ids.map((x) => "wd:" + x).join(" ")} } ?g wdt:P279 ?p .
      OPTIONAL { ?p rdfs:label ?pL . FILTER(LANG(?pL) = "es" || LANG(?pL) = "en") } }`);
    for (const b of rows) {
      const g = qid(val(b, "g")), pq = qid(val(b, "p"));
      if (!g || !pq) continue;
      const arr = gParents.get(g) || [];
      if (!arr.includes(pq)) arr.push(pq);
      gParents.set(g, arr);
      if (b.pL) setLabel(pq, b.pL.value, b.pL["xml:lang"]);
    }
  });
  frontier = [...new Set([...gParents.values()].flat())].filter((q) => !gParents.has(q));
}
console.log("géneros en la jerarquía:", gParents.size);
// ancestros en orden de cercanía: [[qid, nivel], ...]
const ancCache = new Map();
const ancestors = (q) => {
  if (ancCache.has(q)) return ancCache.get(q);
  const out = [], seen = new Set([q]);
  let lvl = [q];
  for (let d = 1; d <= 5 && lvl.length; d++) {
    const next = [];
    for (const g of lvl) for (const pq of gParents.get(g) || []) if (!seen.has(pq)) { seen.add(pq); out.push([pq, d]); next.push(pq); }
    lvl = next;
  }
  ancCache.set(q, out);
  return out;
};
const famCache = new Map();
const famQ = (q, label) => {
  if (famCache.has(q)) return famCache.get(q);
  let f = famOf(label || gLabel.get(q) || "");
  if (f === 14) for (const [a] of ancestors(q)) { const fa = famOf(gLabel.get(a) || ""); if (fa !== 14) { f = fa; break; } }
  famCache.set(q, f);
  return f;
};
// rama principal: el ancestro más lejano (hasta 3 niveles) de la misma familia que sea un género usado
// por alguna ficha y no el nombre genérico de la familia. Más arriba, Wikidata llega a clases abstractas
// («objeto», «actividad»), por eso «Otros estilos» no tiene ramas de Wikidata.
const rootQ = (q, f) => {
  if (f === 14) return null;
  let best = null, bd = 0;
  for (const [a, d] of ancestors(q)) {
    const l = gLabel.get(a);
    if (!l || d > 3 || d <= bd || !usedGenre.has(a) || famQ(a, l) !== f || isGeneric(cap(l), f, FAM[f])) continue;
    best = a; bd = d;
  }
  return best;
};

// 6. armar salida compacta
const places = [], placeIdx = new Map(), countries = [], countryIdx = new Map(), artistsOut = [], artistIdx = new Map(), subs = [], subIdx = new Map();
const cIdx = (cid) => { if (!cid || !countryInfo.has(cid)) return -1; if (!countryIdx.has(cid)) { const c = countryInfo.get(cid); countryIdx.set(cid, countries.length); countries.push([c.n, c.a3, c.num || ""]); } return countryIdx.get(cid); };
const pIdx = (key, name, ci, ll) => { if (!placeIdx.has(key)) { placeIdx.set(key, places.length); places.push([name, ci, ll[0], ll[1]]); } return placeIdx.get(key); };
const aIdx = (n) => { if (!artistIdx.has(n)) { artistIdx.set(n, artistsOut.length); artistsOut.push(n); } return artistIdx.get(n); };
const sIdx = (n) => { if (!subIdx.has(n)) { subIdx.set(n, subs.length); subs.push(n); } return subIdx.get(n); };
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const subQid = new Map(); // etiqueta del subgénero → su QID en Wikidata
const out = []; const seenYt = new Set(); let noPlace = 0, exact = 0;
function placeOf(ar, x) {
  let p = -1;
  if (ar.pl && ar.plc && placeName.get(ar.pl) && !isLabelId(placeName.get(ar.pl), ar.pl)) { p = pIdx(ar.pl, placeName.get(ar.pl), cIdx(ar.plco), ar.plc); exact++; }
  else {
    const co = (ar.co && countryInfo.has(ar.co) && ar.co) || (x.o && countryInfo.has(x.o) && x.o);
    if (co && countryInfo.get(co).c) p = pIdx("c" + co, countryInfo.get(co).n, cIdx(co), countryInfo.get(co).c);
  }
  return p;
}
function styleOf(ar, x) {
  // las etiquetas que no son géneros musicales (cine, comedia…) no cuentan
  const gl = [...(x ? x.g.entries() : []), ...(ar ? ar.g.entries() : [])].filter(([, l]) => !isNotMusic(l));
  let fam = 14, sub = gl[0] || null;
  for (const [q, l] of gl) { const f = famQ(q, l); if (f !== 14) { fam = f; sub = [q, l]; break; } }
  if (!sub) return [fam, -1];
  const label = cap(sub[1]);
  if (!subQid.has(label)) subQid.set(label, [sub[0], fam]);
  return [fam, sIdx(label)];
}
// Sin ningún género (ni en Wikidata ni en Discogs) la ficha igual entra, en «Otros estilos» con el
// subgénero «Sin clasificar»: tiene lugar y video, y se encuentra por artista o título.
const UNCL = "Sin clasificar";
let uncl = 0;
const orUncl = (st) => (st[1] >= 0 ? st : (uncl++, [14, sIdx(UNCL)]));
// Filas en el orden de COLS (src/lib/format.js): cambiar una columna obliga a subir FORMAT_VERSION.
const artOk = (aid) => { const ar = aid && artists.get(aid); return ar && !isLabelId(ar.n, aid) ? ar : null; };
for (const x of songs.values()) {
  if (seenYt.has(x.yt)) continue;
  const ar = artOk(x.a[0]); if (!ar) continue;
  const p = placeOf(ar, x); if (p < 0) { noPlace++; continue; }
  seenYt.add(x.yt);
  out.push([x.yt, x.t, aIdx(ar.n), x.y || 0, p, ...orUncl(styleOf(ar, x)), x.id]);
}
const albOut = [];
for (const x of albums.values()) {
  const ar = artOk(x.a[0]); if (!ar) continue;
  const p = placeOf(ar, { o: null }); if (p < 0) continue;
  albOut.push([x.pl, x.t, aIdx(ar.n), x.y || 0, p, ...orUncl(styleOf(ar, x)), x.id]);
}
const chOut = [];
for (const [aid, ch] of chans) {
  const ar = artOk(aid); if (!ar) continue;
  const p = placeOf(ar, { o: null }); if (p < 0) continue;
  chOut.push([ch, aIdx(ar.n), p, ...orUncl(styleOf(ar, null)), aid]);
}
// MusicBrainz: el artista se ubica como los de Wikidata si tiene código; si no, por su área
// (la primera que tenga coordenadas subiendo de barrio a ciudad, región y país).
let mbSongs = 0, mbChans = 0, mbNoGenre = 0, mbDg = 0;
if (MB) {
  const AREA_COUNTRY = 1; // tipo de área «país» en MusicBrainz
  const mbPlace = (ai) => {
    let co = null, at = null;
    for (let i = ai; i >= 0; i = MB.areas[i][3]) {
      const [name, type, q] = MB.areas[i], inf = q && areaInfo.get(q);
      if (!co && type === AREA_COUNTRY && q && countryInfo.has(q)) co = q;
      if (!at && inf && inf.c) at = [q, inf, name];
    }
    if (!at) return -1;
    const [q, inf, name] = at;
    const cq = co || (inf.co && countryInfo.has(inf.co) ? inf.co : null);
    if (countryInfo.has(q)) return countryInfo.get(q).c ? pIdx("c" + q, countryInfo.get(q).n, cIdx(q), countryInfo.get(q).c) : -1;
    return pIdx(q, inf.n && !isLabelId(inf.n, q) ? inf.n : name, cIdx(cq), inf.c);
  };
  // géneros de Discogs del artista, como los de Wikidata: Map(QID o "dg:etiqueta" → nombre)
  const dgPair = (l) => (dgQ.has(l) && gLabel.has(dgQ.get(l)) ? [dgQ.get(l), gLabel.get(dgQ.get(l))] : ["dg:" + l, l]);
  const dgG = (id) => {
    const ls = id && DG && DG.artists[id];
    if (!ls) return null;
    return { g: new Map(ls.map(dgPair)) };
  };
  // géneros de una lista de discos (índices en MB.rgs), del más repetido al menos: primero los de Wikidata
  // y, si ningún disco tiene, los de Discogs. { g: Map, src: "wd" | "dg" } o null
  const RGS = MB.rgs || [];
  const discG = (list) => {
    if (!list || !list.length) return null;
    for (const src of ["wd", "dg"]) {
      const n = new Map(), lab = new Map();
      for (const i of list) {
        const [wd, dm] = RGS[i] || [];
        const pairs = src === "wd" ? [...((wd && rgG.get(wd)) || [])] : ((dm && DG && DG.masters && DG.masters[dm]) || []).map(dgPair);
        for (const [q, l] of pairs) { n.set(q, (n.get(q) || 0) + 1); lab.set(q, l); }
      }
      if (n.size) return { g: new Map([...n].sort((a, b) => b[1] - a[1]).map(([q]) => [q, lab.get(q)])), src };
    }
    return null;
  };
  // discos de todas las canciones de cada artista: para los temas sin discos propios con género y los canales
  const artRgs = new Map();
  for (const r of MB.recs) if (r[4]) { const l = artRgs.get(r[2]); if (l) l.push(...r[4]); else artRgs.set(r[2], [...r[4]]); }
  const who = MB.artists.map(([name, wd, ai, , dg], i) => {
    const ar = artOk(wd);
    let p = ar ? placeOf(ar, { o: null }) : -1;
    if (p < 0 && ai >= 0) p = mbPlace(ai);
    return p < 0 ? null : { n: ar ? ar.n : name, ar, p, dg: dgG(dg), rgs: artRgs.get(i) };
  });
  // el género sale del artista en Wikidata; si no, del artista en Discogs; si no, de los discos de la
  // canción (Wikidata y luego Discogs); si no, de los discos de todas las canciones del artista
  const mbStyle = (w, rgs) => {
    let st = styleOf(w.ar, null);
    if (st[1] < 0 && w.dg) { st = styleOf(null, w.dg); if (st[1] >= 0) st.how = "dg"; }
    for (const [list, how] of [[rgs, "disco"], [w.rgs, "discos del artista"]]) {
      if (st[1] >= 0) break;
      const d = discG(list);
      if (d) { st = styleOf(null, d); if (st[1] >= 0) st.how = how + " " + d.src; }
    }
    return st;
  };
  const byHow = new Map();
  const ytWd = new Set(out.map((r) => r[0]));
  for (const [yt, title, ai, year, rgs] of MB.recs) {
    const w = who[ai];
    if (!w || ytWd.has(yt) || seenYt.has(yt)) continue;
    // sin ningún género entra como «Sin clasificar» (los géneros de MusicBrainz tienen licencia no
    // comercial y no se usan)
    let st = mbStyle(w, rgs);
    if (st[1] < 0) { mbNoGenre++; st = orUncl(st); }
    seenYt.add(yt);
    out.push([yt, title, aIdx(w.n), year > 1800 && year <= 2030 ? year : 0, w.p, st[0], st[1], ""]);
    mbSongs++;
    if (st.how === "dg") mbDg++;
    else if (st.how) byHow.set(st.how, (byHow.get(st.how) || 0) + 1);
  }
  const chSeen = new Set(chOut.map((r) => r[0])), artSeen = new Set(chOut.map((r) => r[1]));
  for (const [ch, ai] of MB.chans) {
    const w = who[ai];
    if (!w || chSeen.has(ch)) continue;
    const st = orUncl(mbStyle(w));
    const a = aIdx(w.n);
    if (artSeen.has(a)) continue;
    chSeen.add(ch); artSeen.add(a);
    chOut.push([ch, a, w.p, st[0], st[1], ""]);
    mbChans++;
  }
  console.log(`MusicBrainz sumó ${mbSongs} canciones (${mbDg} con el género de Discogs) y ${mbChans} canales (${mbNoGenre} de esas canciones sin género, como «${UNCL}»)`);
  // de dónde salió el género cuando el artista no lo tenía: «disco wd» = un disco de la canción en Wikidata, etc.
  console.log("género por los discos:", [...byHow].map(([k, v]) => `${k} ${v}`).join(", ") || "ninguno");
}
out.sort((a, b) => a[4] - b[4] || a[3] - b[3]);
albOut.sort((a, b) => a[4] - b[4] || a[3] - b[3]);
chOut.sort((a, b) => a[2] - b[2]);
// subRoot[i]: índice en subs de la rama principal del subgénero i, o -1 si es una rama principal
const subRoot = [];
for (let i = 0, n = subs.length; i < n; i++) {
  const [q, f] = subQid.get(subs[i]) || [];
  const r = q ? rootQ(q, f) : null;
  subRoot[i] = r && cap(gLabel.get(r)) !== subs[i] ? sIdx(cap(gLabel.get(r))) : -1;
}
while (subRoot.length < subs.length) subRoot.push(-1); // ramas agregadas arriba: son principales
console.log("subgéneros con rama principal:", subRoot.filter((r) => r >= 0).length, "de", subs.length);
mkdirSync("data", { recursive: true });
const world = { v: FORMAT_VERSION, built: new Date().toISOString(), source: MB ? (DG ? "Wikidata, MusicBrainz y Discogs (CC0)" : "Wikidata y MusicBrainz (CC0)") : "Wikidata (CC0)", fam: FAM, countries, places, artists: artistsOut, subs, subRoot, songs: out, albums: albOut, chans: chOut };
const errs = validateWorld(world);
if (errs.length) {
  // Respuesta incompleta de Wikidata: no se escribe nada y queda la versión anterior.
  console.error("La biblioteca no pasó la validación: " + errs.join("; "));
  process.exit(1);
}
const json = JSON.stringify(world);
// la completa no va al sitio (pasa los 25 MiB por archivo de Cloudflare): se publica en el release "data"
writeFileSync("data/world.json", json);
writeLibrary(world); // también partida por género, para usarla en local sin pasar por fetch-data
const famCount = FAM.map((f, i) => f + " " + out.filter((s) => s[5] === i).length).join(", ");
console.log(`LISTO en ${Math.round((Date.now() - t0) / 1000)} s: ${out.length} canciones, ${albOut.length} discos, ${chOut.length} canales, ${places.length} lugares, ${countries.length} países, ${artistsOut.length} artistas, ${(json.length / 1e6).toFixed(1)} MB. Lugar exacto: ${exact}. Sin lugar: ${noPlace}.`);
console.log(famCount);
console.log(`«${UNCL}» (sin género en Wikidata ni Discogs): ${uncl} fichas entre canciones, discos y canales`);
