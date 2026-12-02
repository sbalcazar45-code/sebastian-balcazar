// Ficha detallada de una canción, disco o artista: datos de Wikidata (CC0) y resumen de Wikipedia (CC BY-SA).
// La usa api/ficha.mjs; aquí solo hay funciones puras (consulta y lectura de la respuesta) y las llamadas de red.

export const QID = /^Q[1-9]\d{0,11}$/;
// Contacto para Wikimedia (política de User-Agent): el sitio publicado (SITE_URL) o, si no, el repositorio.
const REPO_URL = "https://github.com/sbalcazar45-code/sebastian-balcazar";
export const userAgent = () => `GLOBMUSIC/0.13 (${process.env.SITE_URL || REPO_URL}) ficha`;

// Propiedades de Wikidata que se muestran. Las de entidad devuelven nombres; las demás, valores.
const ENT = {
  perf: "P175", // intérprete
  comp: "P86", // compositor
  lyr: "P676", // letrista
  prod: "P162", // productor
  label: "P264", // sello discográfico
  lang: "P407", // idioma
  album: "P361", // parte de (disco)
  genre: "P136", // género
  country: "P495", // país de origen
  members: "P527", // integrantes (bandas)
  origin: "P740", // lugar de formación
  birthplace: "P19", // lugar de nacimiento
  instrument: "P1303", // instrumento
  tracks: "P658", // lista de canciones (discos)
};
const LIT = {
  date: "P577", // fecha de publicación
  inception: "P571", // fecha de formación
  birth: "P569", // fecha de nacimiento
  mbWork: "P435", // MusicBrainz: obra
  mbGroup: "P436", // MusicBrainz: grupo de lanzamientos
  mbArtist: "P434", // MusicBrainz: artista
  mbRec: "P4404", // MusicBrainz: grabación
  spTrack: "P2207", // Spotify: canción
  spAlbum: "P2205", // Spotify: disco
  spArtist: "P1902", // Spotify: artista
  web: "P856", // sitio oficial
};

export function fichaQuery(q) {
  if (!QID.test(q)) throw new Error("QID inválido");
  const s = `wd:${q}`;
  const parts = [
    ...Object.entries(ENT).map(([k, p]) => `{ BIND("${k}" AS ?k) ${s} wdt:${p} ?v }`),
    ...Object.entries(LIT).map(([k, p]) => `{ BIND("${k}" AS ?k) ${s} wdt:${p} ?v }`),
    `{ BIND("dur" AS ?k) ${s} p:P2047/psn:P2047/wikibase:quantityAmount ?v }`, // duración, en segundos
    `{ BIND("desc" AS ?k) ${s} schema:description ?v FILTER(LANG(?v) = "es" || LANG(?v) = "en") }`,
    `{ BIND("wp" AS ?k) ?v schema:about ${s}; schema:isPartOf <https://es.wikipedia.org/> }`,
    `{ BIND("wpen" AS ?k) ?v schema:about ${s}; schema:isPartOf <https://en.wikipedia.org/> }`,
  ];
  return `SELECT ?k ?v ?vLabel WHERE { ${parts.join(" UNION ")}
  SERVICE wikibase:label { bd:serviceParam wikibase:language "es,mul,en". } }`;
}

const MAX = 12;
const MB = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const SP = /^[0-9A-Za-z]{22}$/;
const ENTITY = /^http:\/\/www\.wikidata\.org\/entity\/(Q\d+)$/;
const httpUrl = (u) => {
  try {
    const x = new URL(u);
    return x.protocol === "https:" || x.protocol === "http:" ? x.href : null;
  } catch {
    return null;
  }
};
const day = (v) => (/^-?\d{4}-\d\d-\d\dT/.test(v || "") && !v.startsWith("-") ? v.slice(0, 10) : null);

// Convierte las filas de la consulta en la ficha que recibe la app. Todo texto sale como texto plano.
export function parseFicha(q, rows) {
  const f = { id: q, links: { wikidata: `https://www.wikidata.org/wiki/${q}` } };
  const add = (k, name) => {
    if (!name) return;
    const a = (f[k] ||= []);
    if (!a.includes(name) && a.length < (k === "tracks" ? 40 : MAX)) a.push(name);
  };
  let descEs = null,
    descEn = null;
  for (const r of rows) {
    const k = r.k?.value,
      v = r.v?.value,
      label = r.vLabel?.value;
    if (!k || !v) continue;
    if (k in ENT) {
      const m = v.match(ENTITY);
      // sin nombre en español ni inglés, el servicio devuelve el código Q: no se muestra
      if (m && label && label !== m[1]) add(k, label);
    } else if (k === "date" || k === "inception" || k === "birth") {
      const d = day(v);
      if (d && (!f[k] || d < f[k])) f[k] = d;
    } else if (k === "dur") {
      const s = Math.round(Number(v));
      if (s > 0 && s < 86400) f.dur = s;
    } else if (k === "desc") {
      if (r.v["xml:lang"] === "es") descEs = v;
      else descEn = v;
    } else if (k === "wp" || k === "wpen") {
      const host = k === "wp" ? "https://es.wikipedia.org/wiki/" : "https://en.wikipedia.org/wiki/";
      if (v.startsWith(host)) f.links[k === "wp" ? "wikipedia" : "wikipediaEn"] = v;
    } else if (k.startsWith("mb") && MB.test(v)) {
      const path = { mbWork: "work", mbGroup: "release-group", mbArtist: "artist", mbRec: "recording" }[k];
      f.links.musicbrainz ||= `https://musicbrainz.org/${path}/${v}`;
    } else if (k.startsWith("sp") && SP.test(v)) {
      const path = { spTrack: "track", spAlbum: "album", spArtist: "artist" }[k];
      f.links.spotify ||= `https://open.spotify.com/${path}/${v}`;
    } else if (k === "web") {
      f.links.web ||= httpUrl(v);
    }
  }
  if (!f.links.web) delete f.links.web;
  f.desc = descEs || descEn || null;
  f.descLang = descEs ? "es" : descEn ? "en" : null;
  return f;
}

export async function fetchFicha(q, { timeout = 15000 } = {}) {
  const r = await fetch("https://query.wikidata.org/sparql", {
    method: "POST",
    headers: {
      "user-agent": userAgent(),
      accept: "application/sparql-results+json",
      "content-type": "application/x-www-form-urlencoded",
    },
    body: "query=" + encodeURIComponent(fichaQuery(q)),
    signal: AbortSignal.timeout(timeout),
  });
  if (!r.ok) throw new Error("Wikidata " + r.status);
  const f = parseFicha(q, (await r.json()).results.bindings);
  f.wiki = await wikiSummary(f.links.wikipedia || f.links.wikipediaEn).catch(() => null);
  return f;
}

// Resumen del artículo de Wikipedia (primer párrafo), sin HTML.
export async function wikiSummary(articleUrl, { timeout = 8000 } = {}) {
  if (!articleUrl) return null;
  const u = new URL(articleUrl);
  const title = u.pathname.replace(/^\/wiki\//, "");
  const r = await fetch(`${u.origin}/api/rest_v1/page/summary/${title}`, {
    headers: { "user-agent": userAgent(), accept: "application/json" },
    signal: AbortSignal.timeout(timeout),
  });
  if (!r.ok) return null;
  const j = await r.json();
  if (j.type === "disambiguation" || !j.extract) return null;
  const extract = j.extract.length > 900 ? j.extract.slice(0, 900).replace(/\s+\S*$/, "") + "…" : j.extract;
  return { extract, url: articleUrl, lang: u.hostname.slice(0, 2) };
}
