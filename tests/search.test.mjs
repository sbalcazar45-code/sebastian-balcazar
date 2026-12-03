// Pruebas de la búsqueda en lenguaje natural (src/lib/search.js).
import { test } from "node:test";
import assert from "node:assert/strict";
import { has, parseQuery, subsByLength } from "../src/lib/search.js";
import { GEN, FAMSYN } from "../src/data/genres.js";
import { CITIES, ADJ } from "../src/data/places.js";

// vocabulario como el de la app al abrir (sin artistas descargados)
const ROCK = GEN.findIndex((g) => g.n === "Rock");
const arts = [{ id: "a1", n: "los prisioneros la voz de los 80" }];
const voc = {
  subsByLen: subsByLength(GEN),
  cityByLen: Object.entries(CITIES).sort((a, b) => b[1][0].length - a[1][0].length),
  countries: ["Chile", "Argentina", "Corea del Sur", "España"],
  adj: ADJ,
  famSyn: FAMSYN,
  findArt: (t) => arts.find((d) => d.n.includes(t))?.id,
};
const q = (s) => parseQuery(s, voc);

test("has busca palabras completas", () => {
  assert.equal(has("rock de chile", "rock"), true);
  assert.equal(has("rock de chile", "de chile"), true);
  assert.equal(has("rockero", "rock"), false);
});

test("subsByLength ordena del subgénero más largo al más corto", () => {
  const l = subsByLength([{ s: ["Rock", "Rock alternativo"] }, { s: ["Pop"] }]);
  assert.deepEqual(l, [
    ["Rock alternativo", 0],
    ["Rock", 0],
    ["Pop", 1],
  ]);
});

test("décadas escritas de varias formas", () => {
  for (const [s, d] of [
    ["1985", 1980],
    ["1980s", 1980],
    ["2003", 2000],
    ["los 80", 1980],
    ["años 90", 1990],
    ["década de los 60", 1960],
    ["70s", 1970],
  ]) {
    const p = q(s);
    assert.equal(p.y0, d, s);
    assert.equal(p.y1, d + 9, s);
  }
  assert.equal(q("rock").y0, 0);
});

test("género, ciudad y década en una frase", () => {
  const p = q("rock de Concepción años 90");
  assert.ok(p.gens.includes(ROCK));
  assert.equal(p.city, "conce");
  assert.equal(p.country, "");
  assert.equal(p.y0, 1990);
});

test("país por nombre y por gentilicio", () => {
  assert.equal(q("cumbia de Argentina").country, "Argentina");
  assert.equal(q("música de Corea del Sur").country, "Corea del Sur");
  assert.equal(q("pop coreano").country, "Corea del Sur");
  assert.equal(q("rock español").country, "España");
});

test("una ciudad gana sobre el país y no se busca gentilicio", () => {
  const p = q("Valparaíso Chile");
  assert.equal(p.city, "valpo");
  assert.equal(p.country, "");
});

test("subgénero del vocabulario de géneros", () => {
  const [s, i] = voc.subsByLen.find(([x]) => x.includes(" ")) || voc.subsByLen[0];
  const p = q(s);
  assert.ok(p.subs.includes(s));
  assert.ok(p.gens.includes(i));
});

test("sinónimos de género cuando no hay subgénero", () => {
  const [i, ws] = FAMSYN[0];
  assert.deepEqual(q(ws[0]).gens, [i]);
});

test("artista solo cuando no se reconoce nada más", () => {
  assert.equal(q("prisioneros").art, "a1");
  assert.equal(q("prisioneros").gens.length, 0);
  assert.equal(q("prisioneros 1985").art, undefined);
  assert.equal(q("pr").art, undefined); // muy corto
  assert.equal(q("nadie conocido").art, undefined);
});
