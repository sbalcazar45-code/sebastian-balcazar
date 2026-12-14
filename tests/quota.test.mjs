// Pruebas del límite de búsquedas en YouTube (lib/quota.mjs, worker/quota.mjs y su uso en el Worker).
import { test } from "node:test";
import assert from "node:assert/strict";
import { COST, DEFAULTS, Quota, limitedResponse, ptDay, readLimits, secsToPtMidnight } from "../lib/quota.mjs";
import { QuotaCounter } from "../worker/quota.mjs";

// almacenamiento de Durable Object simulado
const memStore = () => {
  const m = new Map();
  return {
    m,
    get: async (k) => m.get(k),
    put: async (k, v) => void m.set(k, v),
    delete: async (k) => void m.delete(k),
  };
};
const lim = { budget: 1000, perIp: 3 };

test("readLimits: valores por defecto y variables de texto", () => {
  assert.deepEqual(readLimits({}), DEFAULTS);
  assert.deepEqual(readLimits({ YT_DAILY_BUDGET: "5000", YT_SEARCHES_PER_IP: "7" }), { budget: 5000, perIp: 7 });
  assert.deepEqual(readLimits({ YT_DAILY_BUDGET: "nada", YT_SEARCHES_PER_IP: "-2" }), DEFAULTS);
  assert.equal(COST.musica, 101);
});

test("ptDay y secsToPtMidnight usan la hora de California (renovación del cupo de YouTube)", () => {
  // 07:59 UTC del 15 de diciembre = 23:59 del 14 en California (PST, UTC−8)
  const t = Date.UTC(2026, 11, 15, 7, 59);
  assert.equal(ptDay(t), "2026-12-14");
  assert.equal(ptDay(t + 60e3), "2026-12-15");
  assert.equal(secsToPtMidnight(t), 60);
  // en verano (PDT, UTC−7) la medianoche cae a las 07:00 UTC
  assert.equal(secsToPtMidnight(Date.UTC(2026, 6, 1, 6, 0)), 3600);
});

test("Quota: límite por conexión dentro de la hora y se libera la hora siguiente", async () => {
  let now = Date.UTC(2026, 11, 14, 20, 10);
  const q = new Quota(memStore(), { now: () => now, salt: "s" });
  for (let i = 0; i < 3; i++) assert.equal((await q.spend({ ip: "1.1.1.1", units: 101, ...lim })).ok, true);
  const no = await q.spend({ ip: "1.1.1.1", units: 101, ...lim });
  assert.deepEqual(no, { ok: false, reason: "ip", retry: 50 * 60 });
  // otra conexión sigue pudiendo buscar
  assert.equal((await q.spend({ ip: "2.2.2.2", units: 101, ...lim })).ok, true);
  now += 50 * 60e3;
  assert.equal((await q.spend({ ip: "1.1.1.1", units: 101, ...lim })).ok, true);
});

test("Quota: tope diario compartido, persistente y que se renueva al cambiar el día", async () => {
  const st = memStore();
  let now = Date.UTC(2026, 11, 14, 20, 0);
  const q = new Quota(st, { now: () => now });
  for (let i = 0; i < 9; i++) assert.equal((await q.spend({ ip: "ip" + i, units: 101, ...lim })).ok, true);
  const no = await q.spend({ ip: "otra", units: 101, ...lim });
  assert.equal(no.ok, false);
  assert.equal(no.reason, "budget");
  assert.equal(no.retry, secsToPtMidnight(now));
  assert.equal(st.m.get("used:2026-12-14"), 909);
  // un contador nuevo (el Durable Object se reinició) lee el total guardado
  const q2 = new Quota(st, { now: () => now });
  assert.equal((await q2.spend({ units: 101, ...lim })).reason, "budget");
  // nuevo día en California: cupo completo y el total viejo se borra
  now = Date.UTC(2026, 11, 15, 8, 1);
  assert.deepEqual(await q2.spend({ units: 101, ...lim }), { ok: true, used: 101 });
  assert.equal(st.m.has("used:2026-12-14"), false);
});

test("Quota: la IP no se guarda en el almacenamiento", async () => {
  const st = memStore();
  const q = new Quota(st);
  await q.spend({ ip: "203.0.113.9", units: 101, ...lim });
  assert.equal(JSON.stringify([...st.m]).includes("203.0.113.9"), false);
  assert.equal(
    [...q.ips.keys()].some((k) => k.includes("203")),
    false,
  );
});

test("limitedResponse: 429 sin caché por conexión, 503 cacheable por el día", async () => {
  const a = limitedResponse({ reason: "ip", retry: 120 });
  assert.equal(a.status, 429);
  assert.equal(a.headers.get("cache-control"), "no-store");
  assert.equal(a.headers.get("retry-after"), "120");
  assert.equal((await a.json()).limit, "ip");
  const b = limitedResponse({ reason: "budget", retry: 999 });
  assert.equal(b.status, 503);
  assert.match(b.headers.get("cache-control"), /s-maxage=600/);
  assert.match((await b.json()).error, /límite de hoy/);
});

test("QuotaCounter (Durable Object): responde lo que decide Quota y rechaza pedidos inválidos", async () => {
  const d = new QuotaCounter({ storage: memStore() });
  const post = (b) => d.fetch(new Request("https://quota/spend", { method: "POST", body: JSON.stringify(b) }));
  assert.equal((await (await post({ ip: "x", units: 101, ...lim })).json()).ok, true);
  assert.equal((await post({ units: 0 })).status, 400);
});

// --- el Worker con el contador ---
const store = new Map();
globalThis.caches = {
  default: {
    match: async (req) => store.get(req.url)?.clone(),
    put: async (req, res) => void store.set(req.url, res),
  },
};
let ytCalls = 0;
globalThis.fetch = async (url) => {
  const u = new URL(String(url));
  if (u.origin !== "https://www.googleapis.com") throw new Error("URL inesperada " + u);
  ytCalls++;
  if (u.pathname.endsWith("/search")) return Response.json({ items: [{ id: { videoId: "aaaaaaaaaaa" } }] });
  return Response.json({
    items: [
      {
        id: "aaaaaaaaaaa",
        snippet: { title: "Tema", channelTitle: "Banda - Topic", description: "", publishedAt: "2020-01-01T00:00:00Z" },
        contentDetails: { duration: "PT3M" },
      },
    ],
  });
};
const { default: worker } = await import("../worker/index.mjs");

let doDown = false;
const counter = new QuotaCounter({ storage: memStore() });
const QUOTA = {
  idFromName: (n) => n,
  get: () => ({
    fetch: (u, init) => {
      if (doDown) throw new Error("contador caído");
      return counter.fetch(new Request(u, init));
    },
  }),
};
const env = { ASSETS: { fetch: async () => new Response("") }, YOUTUBE_API_KEY: "k", YT_SEARCHES_PER_IP: "2", QUOTA };
const waits = [];
const ctx = { waitUntil: (p) => waits.push(p) };
const call = async (path, ip = "198.51.100.1") => {
  const r = await worker.fetch(
    new Request("https://globmusic.test" + path, { headers: { "cf-connecting-ip": ip } }),
    env,
    ctx,
  );
  await Promise.all(waits.splice(0));
  return r;
};

test("Worker: solo las búsquedas nuevas gastan cupo; lo guardado en la caché no cuenta", async () => {
  assert.equal((await call("/api/musica?q=uno")).status, 200);
  assert.equal((await call("/api/musica?q=uno")).status, 200); // caché
  assert.equal((await call("/api/musica?q=UNO")).status, 200); // misma clave normalizada
  assert.equal(ytCalls, 2); // search + videos, una sola vez
  assert.equal((await call("/api/musica?q=dos")).status, 200);
  // tercera búsqueda nueva de la misma conexión: frenada, sin llamar a YouTube ni guardarse
  const r = await call("/api/musica?q=tres");
  assert.equal(r.status, 429);
  assert.ok(Number(r.headers.get("retry-after")) > 0);
  assert.equal(r.headers.get("x-content-type-options"), "nosniff");
  assert.equal(ytCalls, 4);
  assert.equal(
    [...store.keys()].some((k) => k.includes("tres")),
    false,
  );
  assert.equal(
    [...store.keys()].some((k) => k.includes("dos")),
    true,
  );
  // lo ya buscado sigue disponible para esa conexión, y otra conexión puede buscar «tres»
  assert.equal((await call("/api/musica?q=uno")).status, 200);
  assert.equal((await call("/api/musica?q=tres", "198.51.100.2")).status, 200);
});

test("Worker: búsquedas inválidas no gastan cupo y /api/buscar también cuenta", async () => {
  const before = counter.quota.used;
  assert.equal((await call("/api/musica?q=", "192.0.2.7")).status, 400);
  assert.equal((await call("/api/buscar?q=a", "192.0.2.7")).status, 400);
  assert.equal(counter.quota.used, before);
  await call("/api/buscar?q=algo", "192.0.2.7");
  assert.equal(counter.quota.used, before + COST.buscar);
});

test("Worker: con el cupo del día agotado responde 503 sin llamar a YouTube", async () => {
  env.YT_DAILY_BUDGET = String(counter.quota.used);
  const calls = ytCalls;
  const r = await call("/api/musica?q=cuatro", "192.0.2.50");
  assert.equal(r.status, 503);
  assert.match((await r.json()).error, /límite de hoy/);
  assert.equal(ytCalls, calls);
  delete env.YT_DAILY_BUDGET;
});

test("Worker: si el contador falla, la búsqueda sigue (el cupo de YouTube es el último freno)", async () => {
  doDown = true;
  const r = await call("/api/musica?q=cinco", "192.0.2.60");
  doDown = false;
  assert.equal(r.status, 200);
});

test("searchSongs (navegador): el frenazo trae el plazo de Retry-After", async () => {
  const { searchSongs, SearchError } = await import("../src/lib/youtubeMusicService.js");
  const prev = globalThis.fetch;
  globalThis.fetch = async () => limitedResponse({ reason: "ip", retry: 300 });
  await assert.rejects(
    () => searchSongs({ q: "x" }),
    (e) => e instanceof SearchError && e.status === 429 && e.retry === 300,
  );
  globalThis.fetch = async () => Response.json({ error: "YouTube no respondió." }, { status: 502 });
  await assert.rejects(
    () => searchSongs({ q: "x" }),
    (e) => e.retry === 0,
  );
  globalThis.fetch = prev;
});
