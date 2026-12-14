// Pruebas de la sesión del panel de artistas con el token de renovación en una cookie HttpOnly
// (api/refresh.mjs y src/artists/session.js), con Supabase simulado.
import { test } from "node:test";
import assert from "node:assert/strict";

process.env.SUPABASE_URL = "https://sb.test";
process.env.SUPABASE_PUBLISHABLE_KEY = "sb_publishable_x";

// Supabase simulado: cada renovación válida rota el token (rt-1 → rt-2 → …)
const sbCalls = [];
let expiresIn = 3600;
const supabase = async (url, init = {}) => {
  const u = new URL(String(url));
  sbCalls.push({ path: u.pathname + u.search, init });
  if (u.pathname === "/auth/v1/token") {
    const { refresh_token } = JSON.parse(init.body);
    if (!/^rt-\d+$/.test(refresh_token)) return Response.json({ error: "invalid_grant" }, { status: 400 });
    const n = +refresh_token.slice(3) + 1;
    return Response.json({
      access_token: "at-" + n,
      refresh_token: "rt-" + n,
      expires_at: Math.floor(Date.now() / 1000) + expiresIn,
    });
  }
  if (u.pathname === "/auth/v1/logout") return new Response(null, { status: 204 });
  throw new Error("URL inesperada " + u);
};
globalThis.fetch = supabase;

const { POST, DELETE, readCookie, COOKIE } = await import("../api/refresh.mjs");
const req = (init = {}, headers = {}) =>
  new Request("https://globmusic.test/api/refresh", { method: "POST", ...init, headers });
const cookieOf = (r) => r.headers.get("set-cookie") || "";

test("servidor: el token del correo pasa a la cookie y nunca vuelve en el cuerpo", async () => {
  const r = await POST(req({ body: JSON.stringify({ refresh_token: "rt-1" }) }, { origin: "https://globmusic.test" }));
  assert.equal(r.status, 200);
  const b = await r.json();
  assert.equal(b.access_token, "at-2");
  assert.equal("refresh_token" in b, false);
  const c = cookieOf(r);
  assert.match(c, /^gm_rt=rt-2;/);
  for (const attr of ["HttpOnly", "Secure", "SameSite=Strict", "Path=/api/refresh", "Max-Age=2592000"])
    assert.ok(c.includes(attr), attr);
  assert.equal(r.headers.get("cache-control"), "no-store");
});

test("servidor: renueva con la cookie y la rota", async () => {
  const r = await POST(req({}, { cookie: "otra=1; gm_rt=rt-5" }));
  assert.equal(r.status, 200);
  assert.equal((await r.json()).access_token, "at-6");
  assert.match(cookieOf(r), /^gm_rt=rt-6;/);
  assert.equal(readCookie(new Request("https://x/", { headers: { cookie: "a=1;gm_rt=rt-9" } })), "rt-9");
  assert.equal(COOKIE, "gm_rt");
});

test("servidor: sin token o con uno vencido responde 401 y borra la cookie", async () => {
  for (const r of [await POST(req()), await POST(req({}, { cookie: "gm_rt=malo" }))]) {
    assert.equal(r.status, 401);
    assert.match(cookieOf(r), /^gm_rt=; .*Max-Age=0/);
  }
});

test("servidor: rechaza pedidos de otro sitio sin tocar Supabase", async () => {
  const n = sbCalls.length;
  const a = await POST(req({}, { cookie: "gm_rt=rt-1", origin: "https://malo.example" }));
  const d = await DELETE(req({ method: "DELETE" }, { origin: "https://malo.example" }));
  assert.equal(a.status, 403);
  assert.equal(d.status, 403);
  assert.equal(cookieOf(a), "");
  assert.equal(sbCalls.length, n);
});

test("servidor: cerrar sesión revoca en Supabase y borra la cookie", async () => {
  const r = await DELETE(req({ method: "DELETE" }, { authorization: "Bearer at-7", cookie: "gm_rt=rt-7" }));
  assert.equal(r.status, 200);
  assert.match(cookieOf(r), /^gm_rt=; .*Max-Age=0/);
  const last = sbCalls.at(-1);
  assert.equal(last.path, "/auth/v1/logout?scope=local");
  assert.equal(last.init.headers.authorization, "Bearer at-7");
});

test("worker: la cookie sobrevive a las cabeceras de seguridad y DELETE está permitido", async () => {
  globalThis.caches = { default: { match: async () => undefined, put: async () => {} } };
  const { default: worker } = await import("../worker/index.mjs");
  const env = { ASSETS: { fetch: async () => new Response("") }, SUPABASE_URL: "https://sb.test" };
  const ctx = { waitUntil: () => {} };
  const r = await worker.fetch(
    new Request("https://globmusic.test/api/refresh", { method: "POST", headers: { cookie: "gm_rt=rt-10" } }),
    env,
    ctx,
  );
  assert.equal(r.status, 200);
  assert.match(r.headers.get("set-cookie"), /gm_rt=rt-11; .*HttpOnly/);
  assert.equal(r.headers.get("x-content-type-options"), "nosniff");
  const d = await worker.fetch(new Request("https://globmusic.test/api/refresh", { method: "DELETE" }), env, ctx);
  assert.equal(d.status, 200);
});

// --- navegador (src/artists/session.js) con el servidor de arriba ---
const store = new Map();
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => void store.set(k, String(v)),
  removeItem: (k) => void store.delete(k),
};
// cookie del navegador simulada: la guarda y la manda solo a /api/refresh, como haría el navegador
let jar = "";
const browserCalls = [];
const browserFetch = async (url, init = {}) => {
  const path = String(url);
  // lo que el servidor simulado le pide a Supabase no pasa por el navegador
  if (path.startsWith("https://sb.test/")) return supabase(url, init);
  browserCalls.push({ path, init });
  if (path !== "/api/refresh") return Response.json({ ok: true, auth: init.headers?.authorization || "" });
  const headers = { ...(init.headers || {}), ...(jar ? { cookie: "gm_rt=" + jar } : {}) };
  const r = await (init.method === "DELETE" ? DELETE : POST)(
    new Request("https://globmusic.test/api/refresh", { method: init.method, headers, body: init.body }),
  );
  const m = (r.headers.get("set-cookie") || "").match(/^gm_rt=([^;]*);.*Max-Age=(\d+)/);
  if (m) jar = m[2] === "0" ? "" : decodeURIComponent(m[1]);
  return r;
};
const session = await import("../src/artists/session.js");
const tokensIn = () => [...store.values()].join(" ");

test("navegador: entrar con el enlace del correo deja solo una marca en el almacenamiento local", async () => {
  globalThis.fetch = browserFetch;
  const loc = {
    hash: "#access_token=at-0&refresh_token=rt-20&expires_in=3600",
    pathname: "/artistas.html",
    search: "",
  };
  let replaced = "";
  assert.equal(session.takeFromHash(loc, { replaceState: (a, b, u) => (replaced = u) }), "");
  assert.equal(replaced, "/artistas.html");
  assert.equal(session.signedIn(), true);
  assert.equal(await session.token(), "at-21");
  assert.equal(jar, "rt-21");
  assert.equal(/at-|rt-/.test(tokensIn()), false);
  assert.equal(store.get("gm-artist-in"), "1");
  // con el token vigente no se vuelve a pedir
  const n = browserCalls.length;
  assert.equal(await session.token(), "at-21");
  assert.equal(browserCalls.length, n);
  const r = await session.api("/api/artista");
  assert.equal(r.auth, "Bearer at-21");
});

test("navegador: por vencer se renueva con la cookie, y los pedidos simultáneos comparten uno", async () => {
  expiresIn = 30; // menos del minuto de margen: cada token() renueva
  await session.logout();
  jar = "rt-30";
  store.set("gm-artist-in", "1");
  const before = browserCalls.filter((c) => c.path === "/api/refresh").length;
  const [a, b] = await Promise.all([session.token(), session.token()]);
  assert.equal(a, "at-31");
  assert.equal(b, "at-31");
  assert.equal(browserCalls.filter((c) => c.path === "/api/refresh").length, before + 1);
  assert.equal(browserCalls.at(-1).init.body, undefined);
  assert.equal(jar, "rt-31");
  expiresIn = 3600;
});

test("navegador: una sesión de la versión anterior se pasa a la cookie y se borra", async () => {
  await session.logout();
  store.set("gm-artist-session", JSON.stringify({ access_token: "at-40", refresh_token: "rt-40", expires_at: 0 }));
  assert.equal(session.signedIn(), true);
  assert.equal(await session.token(), "at-41");
  assert.equal(jar, "rt-41");
  assert.equal(store.has("gm-artist-session"), false);
  assert.equal(/at-|rt-/.test(tokensIn()), false);
});

test("navegador: cerrar sesión revoca, borra la cookie y la marca", async () => {
  await session.token();
  await session.logout();
  const del = browserCalls.at(-1);
  assert.equal(del.init.method, "DELETE");
  assert.match(del.init.headers.authorization, /^Bearer at-/);
  assert.equal(jar, "");
  assert.equal(session.signedIn(), false);
  assert.equal(await session.token(), null);
});

test("navegador: si el servidor rechaza la sesión, queda fuera y api() pide entrar de nuevo", async () => {
  jar = "malo";
  store.set("gm-artist-in", "1");
  await assert.rejects(
    () => session.api("/api/artista"),
    (e) => e.auth === true,
  );
  assert.equal(session.signedIn(), false);
});

test("navegador: sin conexión no cierra la sesión", async () => {
  jar = "rt-50";
  store.set("gm-artist-in", "1");
  globalThis.fetch = async () => {
    throw new TypeError("sin red");
  };
  await assert.rejects(() => session.token(), /No hay conexión/);
  assert.equal(session.signedIn(), true);
  globalThis.fetch = browserFetch;
  assert.equal(await session.token(), "at-51");
});
