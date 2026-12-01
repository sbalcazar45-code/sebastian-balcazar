// Pruebas del árbol de subgéneros (modo un género a la vez).
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildTree, isGeneric, isNotMusic, nice, slug, subKey } from "../src/lib/subgenres.js";

const ELEC = 5;
const elec = new Map([
  ["Música electrónica", 1165],
  ["Electrónica", 224],
  ["Música de baile electrónica", 315],
  ["Música house", 663],
  ["Deep house", 79],
  ["Tech house", 20],
  ["House progresivo", 68],
  ["Techno", 144],
  ["Minimal techno", 9],
  ["Dub techno", 4],
  ["Techno de Detroit", 6],
  ["Trance", 92],
  ["Drum and bass", 85],
  ["Synth-pop", 10],
  ["Synth pop", 30],
]);

test("las etiquetas genéricas no son subgéneros", () => {
  assert.ok(isGeneric("Música electrónica", ELEC, "Electrónica"));
  assert.ok(isGeneric("Electrónica", ELEC, "Electrónica"));
  assert.ok(isGeneric("Música de baile electrónica", ELEC, "Electrónica"));
  assert.ok(isGeneric("", ELEC, "Electrónica"));
  assert.ok(!isGeneric("Techno", ELEC, "Electrónica"));
  assert.ok(isGeneric("Hip-hop", 3, "Hip hop y urbano"));
  assert.equal(subKey("Música house"), "house");
  assert.equal(subKey("Synth-pop"), subKey("Synth pop"));
});

test("arma ramas: minimal techno cuelga de techno y deep house de house", () => {
  const t = buildTree(elec, ELEC, "Electrónica");
  assert.ok(!t.roots.includes("Música electrónica"));
  assert.ok(t.roots.includes("Techno"));
  assert.ok(t.roots.includes("Música house"));
  assert.deepEqual(new Set(t.kids.get("Techno")), new Set(["Minimal techno", "Dub techno", "Techno de Detroit"]));
  assert.deepEqual(new Set(t.kids.get("Música house")), new Set(["Deep house", "Tech house", "House progresivo"]));
  // las ramas principales se ordenan por cantidad, sumando sus hijas
  assert.equal(t.roots[0], "Música house");
  // elegir la rama principal incluye las hijas; elegir una hija, solo esa
  assert.ok(t.members("Techno").has("Minimal techno"));
  assert.deepEqual([...t.members("Minimal techno")], ["Minimal techno"]);
  // un subgénero desconocido (curado o de la URL) se filtra por su propio nombre
  assert.deepEqual([...t.members("Electrónica alemana")], ["Electrónica alemana"]);
});

test("une etiquetas que solo cambian en guiones y usa la más común", () => {
  const t = buildTree(elec, ELEC, "Electrónica");
  assert.ok(t.roots.includes("Synth pop"));
  assert.ok(!t.roots.includes("Synth-pop"));
  assert.equal(t.nodeOf.get("Synth-pop"), "Synth pop");
  assert.deepEqual(new Set(t.members("Synth pop")), new Set(["Synth pop", "Synth-pop"]));
});

test("rama virtual cuando 3 o más terminan en la misma palabra, salvo adjetivos o géneros", () => {
  const rock = new Map([
    ["Heavy metal", 453],
    ["Black metal", 40],
    ["Death metal", 30],
    ["Rock alternativo", 2916],
    ["Metal alternativo", 373],
    ["Rap alternativo", 10],
    ["Pop rock", 1942],
    ["Indie pop", 497],
    ["Emo pop", 5],
    ["Dream pop", 5],
  ]);
  const t = buildTree(rock, 1, "Rock");
  assert.ok(t.roots.includes("Metal"));
  assert.deepEqual(
    new Set(t.kids.get("Metal")),
    new Set(["Heavy metal", "Black metal", "Death metal", "Metal alternativo"]),
  );
  assert.ok(!t.roots.includes("Alternativo"));
  assert.ok(!t.roots.includes("Pop"), "pop es un género propio: no forma rama dentro de Rock");
  const hh = buildTree(
    new Map([
      ["Hip hop francés", 5],
      ["Midwest hip hop", 3],
      ["Pinoy hip hop", 3],
      ["Ragga hip hop", 3],
    ]),
    3,
    "Hip hop y urbano",
  );
  assert.ok(!hh.roots.includes("Hop"));
});

test("nombres para mostrar y para la URL", () => {
  assert.equal(nice("Música house"), "House");
  assert.equal(nice("Música de baile"), "Baile");
  assert.equal(nice("Techno"), "Techno");
  assert.equal(slug("Hip hop y urbano"), "hip-hop-y-urbano");
  assert.equal(slug("Electrónica"), "electronica");
});

test("usa la rama principal de Wikidata cuando la biblioteca la trae", () => {
  const counts = new Map([
    ["Minimal techno", 9],
    ["Acid techno", 3],
    ["Eurodance", 294],
    ["Bubblegum dance", 5],
    ["Electro house", 125],
    ["Música house", 663],
    ["Techno", 144],
  ]);
  const hint = new Map([
    ["Minimal techno", "Techno"],
    ["Eurodance", "Dance"], // la rama no tiene fichas propias: se crea igual
    ["Bubblegum dance", "Eurodance"], // cadena: termina en la rama principal
    ["Electro house", "Música house"],
    ["Techno", ""],
    ["Música house", "Música electrónica"], // rama genérica: queda como principal
  ]);
  const t = buildTree(counts, 5, "Electrónica", hint);
  assert.ok(t.roots.includes("Dance"));
  assert.deepEqual(new Set(t.kids.get("Dance")), new Set(["Eurodance", "Bubblegum dance"]));
  assert.deepEqual(new Set(t.kids.get("Música house")), new Set(["Electro house"]));
  // «Acid techno» no trae rama de Wikidata: se deduce por el nombre
  assert.deepEqual(new Set(t.kids.get("Techno")), new Set(["Minimal techno", "Acid techno"]));
  assert.ok(t.members("Dance").has("Bubblegum dance"));
});

test("las etiquetas que no son géneros musicales nunca son subgénero", () => {
  for (const l of ["Cine pornográfico", "Video para adultos", "Estrado", "Comedia en vivo", "Anime", "Libro de cocina"])
    assert.ok(isNotMusic(l), l);
  for (const l of [
    "Música cinematográfica",
    "Música de videojuegos",
    "Teatro musical",
    "Poesía cantada",
    "Rock cristiano",
  ])
    assert.ok(!isNotMusic(l), l);
  const t = buildTree(
    new Map([
      ["Cine pornográfico", 40],
      ["Música de videojuegos", 100],
      ["Comedia", 9],
    ]),
    14,
    "Otros estilos",
  );
  assert.deepEqual(t.roots, ["Música de videojuegos"]);
});
