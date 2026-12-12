// Pruebas del orden de resultados del buscador (src/lib/rank.js).
import { test } from "node:test";
import assert from "node:assert/strict";
import { near, rank, score, slack, span } from "../src/lib/rank.js";

test("near mide la distancia de edición y corta pasado el límite", () => {
  assert.equal(near("parra", "parra", 1), 0);
  assert.equal(near("para", "parra", 1), 1);
  assert.equal(near("estero", "stereo", 1), 2);
  assert.equal(near("abc", "abcdef", 1), 2);
});

test("slack no acepta errores en textos cortos", () => {
  assert.equal(slack("abc"), 0);
  assert.equal(slack("abcd"), 1);
  assert.equal(slack("abcdefgh"), 2);
});

test("score ordena idéntico, comienzo, palabra, contenido y parecido", () => {
  assert.equal(score("los prisioneros", "los prisioneros"), 0);
  assert.equal(score("los pri", "los prisioneros"), 1);
  assert.equal(score("prisio", "los prisioneros"), 2);
  assert.equal(score("sione", "los prisioneros"), 3);
  assert.equal(score("violeta para", "violeta parra"), 4);
  assert.equal(score("soda estero", "soda stereo"), 4);
  assert.equal(score("prisoneros", "los prisioneros"), 4);
  assert.equal(score("xyz", "los prisioneros"), -1);
  assert.equal(score("rok", "rock"), -1);
  assert.equal(score("", "rock"), -1);
});

test("rank pone primero lo que empieza igual y a igual nota lo más pesado", () => {
  const l = ["the cure", "cure", "secure", "curepipe", "cumbia"];
  assert.deepEqual(
    rank("cure", l, (x) => x),
    ["cure", "curepipe", "the cure", "secure"],
  );
  const w = { a: 1, b: 9 };
  assert.deepEqual(
    rank("rock", ["rock a", "rock b"], (x) => x, { weight: (x) => w[x.at(-1)] }),
    ["rock b", "rock a"],
  );
  assert.deepEqual(
    rank("cuure", l, (x) => x, { fuzzy: false }),
    [],
  );
  assert.deepEqual(rank("cuure", l, (x) => x).slice(0, 1), ["cure"]);
  // con algo que calza, lo parecido no aparece
  assert.deepEqual(
    rank("pink", ["pinner", "pink floyd"], (x) => x),
    ["pink floyd"],
  );
});

test("span ubica lo escrito en el texto original, con tildes y mayúsculas", () => {
  assert.deepEqual(span("Ángel Parra", "angel"), [0, 5]);
  assert.deepEqual(span("Violeta Parra", "parra"), [8, 13]);
  assert.equal(span("Violeta Parra", "zz"), null);
  assert.equal(span("Violeta", ""), null);
});
