// Membresía de artistas: reglas del perfil que un artista publica en GLOBMUSIC. Las usan el panel del
// artista (artistas.html), la API (api/artista.mjs) y el globo. El artista no sube audio: pega los
// enlaces de su música en YouTube y en las plataformas donde ya está, y GLOBMUSIC lleva a la gente a
// escucharla allí. La ubicación es solo ciudad y país, nunca una dirección.

export const LIM = { name: 80, city: 60, country: 60, sub: 60, bio: 600, title: 100 };
export const MAX_TRACKS = 10;
export const MAX_RELEASES = 5;
export const MAX_EVENTS = 8;
// Eventos: el recinto es un lugar público (sala, teatro, bar, festival), nunca un domicilio
export const EV_LIM = { title: 100, venue: 80, price: 40, info: 300 };

// Plataformas que se pueden enlazar, con los dominios aceptados para cada una
export const PLATFORMS = [
  { k: "spotify", n: "Spotify", hosts: ["open.spotify.com"] },
  { k: "apple", n: "Apple Music", hosts: ["music.apple.com"] },
  { k: "youtube", n: "YouTube", hosts: ["www.youtube.com", "youtube.com", "music.youtube.com", "m.youtube.com"] },
  { k: "deezer", n: "Deezer", hosts: ["www.deezer.com", "deezer.com", "deezer.page.link", "link.deezer.com"] },
  { k: "tidal", n: "TIDAL", hosts: ["tidal.com", "listen.tidal.com"] },
  { k: "amazon", n: "Amazon Music", hosts: ["music.amazon.com"] },
  { k: "soundcloud", n: "SoundCloud", hosts: ["soundcloud.com", "on.soundcloud.com"] },
  { k: "bandcamp", n: "Bandcamp", hosts: ["bandcamp.com"], sub: true },
  { k: "instagram", n: "Instagram", hosts: ["www.instagram.com", "instagram.com"] },
  { k: "tiktok", n: "TikTok", hosts: ["www.tiktok.com", "tiktok.com"] },
  { k: "web", n: "Sitio oficial", hosts: null },
];
const PK = new Map(PLATFORMS.map((p) => [p.k, p]));

const S = (v) =>
  String(v ?? "")
    .replace(/\p{Cc}/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
const httpsUrl = (v) => {
  try {
    const u = new URL(S(v));
    return u.protocol === "https:" && !u.username && !u.password && u.href.length <= 300 ? u : null;
  } catch {
    return null;
  }
};
const hostOk = (p, h) => !p.hosts || p.hosts.includes(h) || (p.sub && p.hosts.some((x) => h.endsWith("." + x)));

// ID de un video de YouTube (watch?v=, youtu.be/, shorts/, embed/), o null
export function ytVideo(v) {
  const u = httpsUrl(v);
  if (!u) return null;
  const h = u.hostname.replace(/^(www|m|music)\./, "");
  let id = null;
  if (h === "youtu.be") id = u.pathname.slice(1).split("/")[0];
  else if (h === "youtube.com")
    id =
      u.pathname === "/watch"
        ? u.searchParams.get("v")
        : (u.pathname.match(/^\/(shorts|embed|live)\/([^/]+)/) || [])[2];
  return id && /^[\w-]{11}$/.test(id) ? id : null;
}

// dirección de la página pública: minúsculas sin tildes, con guiones
export const slugify = (s) =>
  S(s)
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40)
    .replace(/-+$/, "");

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const realDay = (s) => DAY.test(s) && !Number.isNaN(Date.parse(s + "T00:00:00Z"));

/* Limpia y revisa un perfil. Devuelve { profile, errors }: profile trae solo los campos conocidos,
   ya recortados; errors, los avisos para el artista (vacío = se puede guardar).
   submit: true exige además lo necesario para enviarlo a revisión. */
export function checkProfile(raw, { submit = false, genres = 15 } = {}) {
  const errors = [];
  const r = raw && typeof raw === "object" ? raw : {};
  const txt = (k, max, label, need) => {
    const v = S(r[k]);
    if (v.length > max) errors.push(`${label}: máximo ${max} caracteres.`);
    if (/[<>]/.test(v)) errors.push(`${label}: no uses los signos < ni >.`);
    if (need && !v) errors.push(`Falta ${label.toLowerCase()}.`);
    return v.slice(0, max);
  };
  const p = {
    name: txt("name", LIM.name, "Nombre artístico", submit),
    city: txt("city", LIM.city, "Ciudad", submit),
    country: txt("country", LIM.country, "País", submit),
    sub: txt("sub", LIM.sub, "Estilo", false),
    bio: txt("bio", LIM.bio, "Biografía", false),
    gen: Number.isInteger(r.gen) && r.gen >= 0 && r.gen < genres ? r.gen : -1,
    links: {},
    tracks: [],
    releases: [],
    events: [],
    rights: r.rights === true,
  };
  if (submit && p.gen < 0) errors.push("Elige el género principal.");
  const links = r.links && typeof r.links === "object" ? r.links : {};
  for (const [k, v] of Object.entries(links)) {
    const pl = PK.get(k);
    if (!pl || !S(v)) continue;
    const u = httpsUrl(v);
    if (!u || !hostOk(pl, u.hostname))
      errors.push(
        `${pl.n}: pega el enlace completo, que empiece con https:// en ${pl.hosts ? pl.hosts[0] : "tu sitio"}.`,
      );
    else p.links[k] = u.href;
  }
  const tracks = Array.isArray(r.tracks) ? r.tracks : [];
  if (tracks.length > MAX_TRACKS) errors.push(`Máximo ${MAX_TRACKS} canciones.`);
  tracks.slice(0, MAX_TRACKS).forEach((t, i) => {
    const title = S(t?.title).slice(0, LIM.title),
      yt = ytVideo(t?.url) || (/^[\w-]{11}$/.test(t?.yt || "") ? t.yt : null), // enlace, o el ID ya guardado
      year = Number(t?.year) || 0;
    if (!title && !S(t?.url) && !t?.yt) return;
    if (!title) errors.push(`Canción ${i + 1}: falta el título.`);
    if (/[<>]/.test(title)) errors.push(`Canción ${i + 1}: no uses los signos < ni >.`);
    if (!yt) errors.push(`Canción ${i + 1}: pega el enlace del video en YouTube (youtube.com/watch?v=… o youtu.be/…).`);
    if (year && (year < 1900 || year > 2100)) errors.push(`Canción ${i + 1}: revisa el año.`);
    if (title && yt) p.tracks.push({ title, yt, ...(year >= 1900 && year <= 2100 ? { year } : {}) });
  });
  if (new Set(p.tracks.map((t) => t.yt)).size !== p.tracks.length) errors.push("Hay un video repetido.");
  if (submit && !p.tracks.length) errors.push("Agrega al menos una canción con su video de YouTube.");
  const rel = Array.isArray(r.releases) ? r.releases : [];
  if (rel.length > MAX_RELEASES) errors.push(`Máximo ${MAX_RELEASES} lanzamientos.`);
  rel.slice(0, MAX_RELEASES).forEach((x, i) => {
    const title = S(x?.title).slice(0, LIM.title),
      date = S(x?.date),
      u = httpsUrl(x?.url);
    if (!title && !date && !S(x?.url)) return;
    if (!title || /[<>]/.test(title)) errors.push(`Lanzamiento ${i + 1}: revisa el título.`);
    if (!realDay(date)) errors.push(`Lanzamiento ${i + 1}: la fecha va como AAAA-MM-DD.`);
    if (!u) errors.push(`Lanzamiento ${i + 1}: el enlace debe empezar con https://`);
    if (title && realDay(date) && u) p.releases.push({ title, date, url: u.href });
  });
  const evs = Array.isArray(r.events) ? r.events : [];
  if (evs.length > MAX_EVENTS) errors.push(`Máximo ${MAX_EVENTS} eventos.`);
  evs.slice(0, MAX_EVENTS).forEach((x, i) => {
    const f = (k, max) => S(x?.[k]).slice(0, max);
    const e = {
      title: f("title", EV_LIM.title),
      date: f("date", 10),
      until: f("until", 10),
      time: f("time", 5),
      venue: f("venue", EV_LIM.venue),
      city: f("city", LIM.city) || p.city,
      country: f("country", LIM.country) || p.country,
      price: f("price", EV_LIM.price),
      info: f("info", EV_LIM.info),
    };
    const tk = S(x?.tickets);
    if (!e.title && !e.date && !e.venue && !tk) return;
    const n = `Evento ${i + 1}`;
    if (!e.title) errors.push(`${n}: falta el nombre.`);
    if (!realDay(e.date)) errors.push(`${n}: la fecha va como AAAA-MM-DD.`);
    if (e.until && (!realDay(e.until) || e.until < e.date)) errors.push(`${n}: revisa la fecha de término.`);
    if (e.time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(e.time)) errors.push(`${n}: la hora va como 21:30.`);
    if (!e.venue) errors.push(`${n}: falta el recinto (sala, teatro, bar o festival).`);
    if (!e.city) errors.push(`${n}: falta la ciudad.`);
    if (Object.values(e).some((v) => /[<>]/.test(v))) errors.push(`${n}: no uses los signos < ni >.`);
    const u = tk ? httpsUrl(tk) : null;
    if (tk && !u) errors.push(`${n}: el enlace de entradas debe empezar con https://`);
    if (e.title && realDay(e.date) && e.venue && e.city && (!tk || u) && !(e.until && e.until < e.date)) {
      const ev = { title: e.title, date: e.date, venue: e.venue, city: e.city, country: e.country };
      if (e.until && e.until !== e.date) ev.until = e.until;
      if (/^([01]\d|2[0-3]):[0-5]\d$/.test(e.time)) ev.time = e.time;
      if (e.price) ev.price = e.price;
      if (e.info) ev.info = e.info;
      if (u) ev.tickets = u.href;
      p.events.push(ev);
    }
  });
  p.events.sort((a, b) => a.date.localeCompare(b.date));
  if (submit && !p.rights) errors.push("Debes declarar que tienes los derechos de la música que publicas.");
  return { profile: p, errors };
}

// Lo que se publica de un perfil aprobado (sin correo ni datos de la cuenta)
export function publicArtist(row) {
  const d = row.data || {};
  return {
    s: row.slug,
    n: d.name,
    c: d.city,
    p: d.country,
    lat: row.lat,
    lng: row.lng,
    g: d.gen,
    sub: d.sub || "",
    bio: d.bio || "",
    l: d.links || {},
    t: (d.tracks || []).map((t) => ({ t: t.title, y: t.yt, ...(t.year ? { yr: t.year } : {}) })),
    r: d.releases || [],
    e: d.events || [],
  };
}

// Revisa la lista pública que recibe el navegador (por si la API devuelve algo raro)
export const okArtist = (a) =>
  a &&
  typeof a.s === "string" &&
  /^[a-z0-9-]{2,40}$/.test(a.s) &&
  typeof a.n === "string" &&
  Number.isFinite(a.lat) &&
  Number.isFinite(a.lng) &&
  Math.abs(a.lat) <= 90 &&
  Math.abs(a.lng) <= 180 &&
  Number.isInteger(a.g) &&
  Array.isArray(a.t);

// Lanzamientos de artistas para el panel Novedades: los de los últimos 90 días y los próximos 60
export function artistReleases(list, today) {
  const t = Date.parse(today + "T00:00:00Z"),
    out = [];
  for (const a of list)
    for (const r of a.r || []) {
      const d = Date.parse(r.date + "T00:00:00Z");
      if (d >= t - 90 * 864e5 && d <= t + 60 * 864e5)
        out.push({
          tipo: "lanzamiento",
          fecha: r.date,
          titulo: r.title,
          texto: a.bio ? a.bio.slice(0, 200) : "",
          fuente: "GLOBMUSIC Artistas",
          url: r.url,
          artista: a.n,
          lugar: `${a.c}, ${a.p}`,
          ind: a.s,
        });
    }
  return out.sort((a, b) => (a.fecha < b.fecha ? 1 : -1));
}

// Eventos que no han terminado (fecha de término, o de inicio, desde hoy en adelante)
export const upcoming = (events, today) => (events || []).filter((e) => (e.until || e.date) >= today);

// Eventos de artistas para el panel Novedades (pestañas Todo y Eventos)
export function artistEvents(list, today) {
  const out = [];
  for (const a of list)
    for (const e of upcoming(a.e, today))
      out.push({
        tipo: "evento",
        fecha: e.date,
        ...(e.until ? { hasta: e.until } : {}),
        titulo: e.title,
        texto: [e.time ? `${e.time} h` : "", e.price || "", e.info || ""].filter(Boolean).join(" · "),
        fuente: "GLOBMUSIC Artistas",
        url: e.tickets || "",
        artista: a.n,
        lugar: [e.venue, e.city, e.country].filter(Boolean).join(", "),
        ind: a.s,
        ...(e.tickets ? { tickets: e.tickets } : {}),
      });
  return out.sort((a, b) => a.fecha.localeCompare(b.fecha));
}
