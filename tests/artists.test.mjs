// Membresía de artistas: reglas del perfil y el recorrido completo de la API con Supabase simulado.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  checkProfile,
  ytVideo,
  slugify,
  publicArtist,
  okArtist,
  artistReleases,
  artistEvents,
  upcoming,
} from "../src/lib/artists.js";

const GOOD = {
  name: "Los Ñandúes",
  city: "Valparaíso",
  country: "Chile",
  gen: 3,
  sub: "Cumbia",
  bio: "Cumbia del puerto.",
  links: { spotify: "https://open.spotify.com/artist/abc", bandcamp: "https://nandues.bandcamp.com/" },
  tracks: [{ title: "Cerro Alegre", url: "https://youtu.be/dQw4w9WgXcQ", year: 2026 }],
  releases: [{ title: "Puerto", date: "2026-12-01", url: "https://open.spotify.com/album/x" }],
  rights: true,
};

test("ytVideo: formatos de YouTube y enlaces que no son videos", () => {
  assert.equal(ytVideo("https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=3"), "dQw4w9WgXcQ");
  assert.equal(ytVideo("https://youtu.be/dQw4w9WgXcQ"), "dQw4w9WgXcQ");
  assert.equal(ytVideo("https://music.youtube.com/watch?v=dQw4w9WgXcQ"), "dQw4w9WgXcQ");
  assert.equal(ytVideo("https://www.youtube.com/shorts/dQw4w9WgXcQ"), "dQw4w9WgXcQ");
  assert.equal(ytVideo("http://youtu.be/dQw4w9WgXcQ"), null);
  assert.equal(ytVideo("https://evil.com/watch?v=dQw4w9WgXcQ"), null);
  assert.equal(ytVideo("https://www.youtube.com/@canal"), null);
});

test("slugify: sin tildes, minúsculas y guiones", () => {
  assert.equal(slugify("  Los Ñandúes & Cía. "), "los-nandues-cia");
  assert.equal(slugify("<>"), "");
});

test("checkProfile: perfil completo pasa y se limpia", () => {
  const { profile, errors } = checkProfile(GOOD, { submit: true });
  assert.deepEqual(errors, []);
  assert.equal(profile.tracks[0].yt, "dQw4w9WgXcQ");
  assert.equal(profile.links.bandcamp, "https://nandues.bandcamp.com/");
  assert.ok(!("extra" in profile));
});

test("checkProfile: errores típicos", () => {
  const bad = checkProfile(
    {
      ...GOOD,
      name: "<script>",
      links: { spotify: "https://evil.com/x", inventada: "https://x.com" },
      tracks: [{ title: "Sin video", url: "https://vimeo.com/1" }],
      releases: [{ title: "X", date: "2026-13-45", url: "ftp://x" }],
      rights: false,
    },
    { submit: true },
  );
  const all = bad.errors.join(" | ");
  assert.match(all, /signos < ni >/);
  assert.match(all, /Spotify/);
  assert.match(all, /YouTube/);
  assert.match(all, /AAAA-MM-DD/);
  assert.match(all, /derechos/);
  assert.equal(Object.keys(bad.profile.links).length, 0);
  // un borrador incompleto se puede guardar
  assert.deepEqual(checkProfile({ name: "Solo el nombre" }).errors, []);
  assert.match(checkProfile({ name: "x" }, { submit: true }).errors.join(" "), /al menos una canción/);
});

test("publicArtist, okArtist y lanzamientos para Novedades", () => {
  const a = publicArtist({ slug: "los-nandues", data: checkProfile(GOOD).profile, lat: -33.05, lng: -71.62 });
  assert.equal(a.n, "Los Ñandúes");
  assert.deepEqual(a.t, [{ t: "Cerro Alegre", y: "dQw4w9WgXcQ", yr: 2026 }]);
  assert.ok(okArtist(a));
  assert.ok(!okArtist({ ...a, lat: 200 }));
  const r = artistReleases([a], "2026-12-12");
  assert.equal(r.length, 1);
  assert.equal(r[0].artista, "Los Ñandúes");
  assert.equal(artistReleases([a], "2027-06-01").length, 0);
});

test("eventos: se limpian, ordenan y salen en Novedades con sus entradas", () => {
  const { profile, errors } = checkProfile({
    ...GOOD,
    events: [
      { title: "Festival", date: "2027-01-10", until: "2027-01-12", venue: "Parque", city: "Olmué", price: "Gratis" },
      {
        title: "Lanzamiento en vivo",
        date: "2026-12-20",
        time: "21:30",
        venue: "Teatro Municipal",
        tickets: "https://www.passline.com/evento/x",
        price: "Desde $10.000",
        info: "+18",
      },
      { title: "", date: "", venue: "", tickets: "" }, // fila vacía: se ignora
    ],
  });
  assert.deepEqual(errors, []);
  assert.deepEqual(
    profile.events.map((e) => e.title),
    ["Lanzamiento en vivo", "Festival"],
  );
  assert.equal(profile.events[0].city, "Valparaíso"); // la ciudad del artista por omisión
  assert.equal(profile.events[1].until, "2027-01-12");
  const bad = checkProfile({
    ...GOOD,
    events: [{ title: "X", date: "2026-12-20", until: "2026-12-01", time: "25:00", venue: "", tickets: "http://x" }],
  }).errors.join(" | ");
  assert.match(bad, /término/);
  assert.match(bad, /hora/);
  assert.match(bad, /recinto/);
  assert.match(bad, /entradas/);
  const a = publicArtist({ slug: "los-nandues", data: profile, lat: -33.05, lng: -71.62 });
  assert.equal(upcoming(a.e, "2026-12-25").length, 1);
  assert.equal(upcoming(a.e, "2027-01-11").length, 1); // el festival sigue hasta el 12
  const n = artistEvents([a], "2026-12-12");
  assert.equal(n[0].tickets, "https://www.passline.com/evento/x");
  assert.equal(n[0].lugar, "Teatro Municipal, Valparaíso, Chile");
  assert.match(n[0].texto, /21:30 h · Desde \$10.000 · \+18/);
  assert.equal(n[1].hasta, "2027-01-12");
});

/* ---------- API con Supabase simulado ---------- */
Object.assign(process.env, {
  SUPABASE_URL: "https://sb.test",
  SUPABASE_SECRET_KEY: "sb_secret_x",
  SUPABASE_PUBLISHABLE_KEY: "sb_publishable_x",
  GM_ADMIN_EMAILS: "admin@globmusic.test",
  GM_BILLING_ENABLED: "",
  SITE_URL: "https://globmusic.test",
});
const USERS = {
  tok_art: { id: "11111111-1111-1111-1111-111111111111", email: "art@x.test" },
  tok_adm: { id: "22222222-2222-2222-2222-222222222222", email: "admin@globmusic.test" },
};
const rows = new Map();
let otp = null;
const filterRows = (u) => {
  let list = [...rows.values()];
  for (const [k, v] of u.searchParams) {
    if (k === "select" || k === "order" || k === "limit" || k === "on_conflict") continue;
    if (v.startsWith("eq.")) list = list.filter((r) => String(r[k]) === decodeURIComponent(v.slice(3)));
    if (v.startsWith("neq.")) list = list.filter((r) => String(r[k]) !== decodeURIComponent(v.slice(4)));
    if (v === "not.is.null") list = list.filter((r) => r[k] != null);
  }
  return list;
};
globalThis.fetch = async (url, init = {}) => {
  const u = new URL(url);
  const res = (b, status = 200) => new Response(JSON.stringify(b), { status });
  if (u.pathname === "/auth/v1/user") {
    const t = (init.headers.authorization || "").replace("Bearer ", "");
    return USERS[t] ? res(USERS[t]) : res({}, 401);
  }
  if (u.pathname === "/auth/v1/otp") {
    otp = { body: JSON.parse(init.body), redirect: u.searchParams.get("redirect_to") };
    return res({});
  }
  if (u.pathname === "/rest/v1/artist_subs") return res([]);
  if (u.pathname === "/rest/v1/artist_profiles") {
    const m = init.method || "GET";
    if (m === "GET") return res(filterRows(u));
    if (m === "POST") {
      const b = JSON.parse(init.body);
      const r = {
        draft: {},
        data: null,
        status: "draft",
        review_note: "",
        lat: null,
        lng: null,
        approved_at: null,
        ...rows.get(b.user_id),
        ...b,
      };
      rows.set(b.user_id, r);
      return res([r], 201);
    }
    if (m === "PATCH") {
      const out = filterRows(u).map((r) => Object.assign(r, JSON.parse(init.body)));
      return res(out);
    }
  }
  return res({ error: "no simulado " + u.pathname }, 500);
};
const call = async (mod, method, { tok, body, qs = "" } = {}) => {
  const { [method]: h } = await import(`../api/${mod}.mjs`);
  const r = await h(
    new Request("https://globmusic.test/api/" + mod + qs, {
      method,
      headers: { "content-type": "application/json", ...(tok ? { authorization: "Bearer " + tok } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    }),
  );
  return { status: r.status, body: await r.json() };
};

test("API: login, perfil, envío a revisión, aprobación y lista pública", async () => {
  let r = await call("login", "POST", { body: { email: "Art@X.test", t0: Date.now() - 5000 } });
  assert.equal(r.status, 200);
  assert.equal(otp.body.email, "art@x.test");
  assert.equal(otp.redirect, "https://globmusic.test/artistas.html");
  otp = null;
  r = await call("login", "POST", { body: { email: "bot@x.test", t0: Date.now() } }); // demasiado rápido
  assert.equal(r.status, 200);
  assert.equal(otp, null);

  assert.equal((await call("artista", "GET")).status, 401);
  r = await call("artista", "GET", { tok: "tok_art" });
  assert.equal(r.body.profile, null);
  assert.equal(r.body.member, true); // beta: sin cobro
  assert.equal(r.body.admin, false);

  r = await call("artista", "PUT", { tok: "tok_art", body: { profile: { ...GOOD, rights: false } } });
  assert.equal(r.status, 200);
  assert.equal(r.body.profile.slug, "los-nandues");
  r = await call("artista", "POST", { tok: "tok_art", body: { action: "submit" } });
  assert.equal(r.status, 400);
  assert.match(r.body.error, /derechos/);
  await call("artista", "PUT", { tok: "tok_art", body: { profile: GOOD } });
  r = await call("artista", "POST", { tok: "tok_art", body: { action: "submit" } });
  assert.equal(r.body.profile.status, "pending");

  // nada público antes de aprobar
  assert.deepEqual((await call("artistas", "GET")).body.artists, []);

  assert.equal((await call("artistas-admin", "GET", { tok: "tok_art" })).status, 403);
  r = await call("artistas-admin", "GET", { tok: "tok_adm" });
  assert.equal(r.body.list.length, 1);
  const uid = r.body.list[0].user_id;
  r = await call("artistas-admin", "POST", { tok: "tok_adm", body: { user_id: uid, action: "approve" } });
  assert.equal(r.status, 400); // falta la ubicación
  r = await call("artistas-admin", "POST", {
    tok: "tok_adm",
    body: { user_id: uid, action: "approve", lat: -33.04723, lng: -71.61268 },
  });
  assert.equal(r.status, 200);
  assert.equal(r.body.row.lat, -33.05); // redondeado a la ciudad

  r = await call("artistas", "GET");
  assert.equal(r.body.artists.length, 1);
  assert.equal(r.body.artists[0].s, "los-nandues");
  assert.ok(!JSON.stringify(r.body).includes("art@x.test")); // sin correo

  // un cambio no se publica sin revisión
  await call("artista", "PUT", { tok: "tok_art", body: { profile: { ...GOOD, name: "Otro nombre" } } });
  r = await call("artistas", "GET");
  assert.equal(r.body.artists[0].n, "Los Ñandúes");
  assert.equal(r.body.artists[0].s, "los-nandues"); // la dirección queda fija

  r = await call("artistas-admin", "POST", { tok: "tok_adm", body: { user_id: uid, action: "reject" } });
  assert.equal(r.status, 400); // sin motivo
  await call("artistas-admin", "POST", { tok: "tok_adm", body: { user_id: uid, action: "suspend", note: "Reclamo" } });
  assert.deepEqual((await call("artistas", "GET")).body.artists, []);
});

test("API: con el cobro activo, enviar exige la membresía", async () => {
  process.env.GM_BILLING_ENABLED = "true";
  try {
    rows.clear();
    await call("artista", "PUT", { tok: "tok_art", body: { profile: GOOD } });
    const r = await call("artista", "POST", { tok: "tok_art", body: { action: "submit" } });
    assert.equal(r.status, 402);
    assert.equal(r.body.pay, true);
  } finally {
    process.env.GM_BILLING_ENABLED = "";
  }
});
