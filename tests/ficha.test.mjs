// Pruebas de la ficha detallada (Wikidata y Wikipedia simulados).
import { test } from "node:test";
import assert from "node:assert/strict";
import { fichaQuery, parseFicha } from "../lib/ficha.mjs";

const E = (q) => ({ type: "uri", value: "http://www.wikidata.org/entity/" + q });
const row = (k, v, vLabel) => ({
  k: { value: k },
  v: typeof v === "string" ? { value: v } : v,
  ...(vLabel ? { vLabel: { value: vLabel } } : {}),
});

test("la consulta solo acepta códigos de Wikidata", () => {
  assert.match(fichaQuery("Q187745"), /wd:Q187745 wdt:P175/);
  for (const bad of ["Q0", "q1", "Q1 }", "P31", "Q1; DROP", ""]) assert.throws(() => fichaQuery(bad));
});

test("lee la ficha: nombres, fechas, duración y enlaces", () => {
  const f = parseFicha("Q187745", [
    row("perf", E("Q15862"), "Queen"),
    row("comp", E("Q15869"), "Freddie Mercury"),
    row("comp", E("Q15869"), "Freddie Mercury"), // repetido
    row("genre", E("Q999"), "Q999"), // sin nombre: se omite
    row("date", "1975-10-31T00:00:00Z"),
    row("date", "1976-01-01T00:00:00Z"), // se queda con la más antigua
    row("dur", "354.0"),
    row("desc", { value: "song by Queen", "xml:lang": "en" }),
    row("desc", { value: "canción de Queen", "xml:lang": "es" }),
    row("wp", "https://es.wikipedia.org/wiki/Bohemian_Rhapsody"),
    row("mbWork", "41c94a08-a551-3c86-bb17-d9a52e3a618b"),
    row("spTrack", "7tFiyTwD0nx5a1eklYtX2J"),
    row("web", "https://queenonline.com/"),
  ]);
  assert.deepEqual(f.perf, ["Queen"]);
  assert.deepEqual(f.comp, ["Freddie Mercury"]);
  assert.equal(f.genre, undefined);
  assert.equal(f.date, "1975-10-31");
  assert.equal(f.dur, 354);
  assert.equal(f.desc, "canción de Queen");
  assert.equal(f.descLang, "es");
  const solo = parseFicha("Q2", [row("desc", { value: "song by Queen", "xml:lang": "en" })]);
  assert.equal(solo.desc, "song by Queen");
  assert.equal(solo.descLang, "en");
  assert.equal(f.links.wikipedia, "https://es.wikipedia.org/wiki/Bohemian_Rhapsody");
  assert.equal(f.links.musicbrainz, "https://musicbrainz.org/work/41c94a08-a551-3c86-bb17-d9a52e3a618b");
  assert.equal(f.links.spotify, "https://open.spotify.com/track/7tFiyTwD0nx5a1eklYtX2J");
  assert.equal(f.links.web, "https://queenonline.com/");
  assert.equal(f.links.wikidata, "https://www.wikidata.org/wiki/Q187745");
});

test("descarta enlaces y valores peligrosos o mal formados", () => {
  const f = parseFicha("Q1", [
    row("web", "javascript:alert(1)"),
    row("wp", "https://evil.example/wiki/X"),
    row("mbWork", "no-es-un-uuid"),
    row("spTrack", "corto"),
    row("date", "-0500-01-01T00:00:00Z"),
    row("dur", "-3"),
    row("perf", E("Q2"), "<b>Banda</b>"),
  ]);
  assert.deepEqual(Object.keys(f.links), ["wikidata"]);
  assert.equal(f.date, undefined);
  assert.equal(f.dur, undefined);
  // el texto viaja tal cual; la app lo escapa al mostrarlo
  assert.deepEqual(f.perf, ["<b>Banda</b>"]);
});

test("la API valida el código, guarda en caché y avisa si Wikidata falla", async () => {
  let fail = false;
  globalThis.fetch = async (url) => {
    const u = String(url);
    if (u.startsWith("https://query.wikidata.org/")) {
      if (fail) return new Response("error", { status: 503 });
      return Response.json({
        results: {
          bindings: [row("perf", E("Q15862"), "Queen"), row("wp", "https://es.wikipedia.org/wiki/Bohemian_Rhapsody")],
        },
      });
    }
    if (u === "https://es.wikipedia.org/api/rest_v1/page/summary/Bohemian_Rhapsody")
      return Response.json({ type: "standard", extract: "Canción de Queen." });
    throw new Error("URL inesperada " + u);
  };
  const { GET } = await import("../api/ficha.mjs");
  const ok = await GET(new Request("https://x.test/api/ficha?id=Q187745"));
  assert.equal(ok.status, 200);
  assert.match(ok.headers.get("cache-control"), /s-maxage=604800/);
  const f = await ok.json();
  assert.deepEqual(f.perf, ["Queen"]);
  assert.equal(f.wiki.extract, "Canción de Queen.");
  assert.equal(f.wiki.lang, "es");
  assert.equal((await GET(new Request("https://x.test/api/ficha?id=Q1%20UNION"))).status, 400);
  fail = true;
  const bad = await GET(new Request("https://x.test/api/ficha?id=Q187745"));
  assert.equal(bad.status, 502);
  assert.match(bad.headers.get("cache-control"), /s-maxage=60/);
});
