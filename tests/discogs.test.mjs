// Pruebas de la lectura de géneros del volcado de Discogs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { dgName, dgVariants, masterStyles, styleCounts, topStyles, unxml } from "../scripts/lib/discogs.mjs";

const master = (ids, genres, styles) =>
  `<master id="1"><main_release>2</main_release><artists>${ids
    .map((id) => `<artist><id>${id}</id><name>A${id}</name><join>,</join></artist>`)
    .join("")}</artists><genres>${genres.map((g) => `<genre>${g}</genre>`).join("")}</genres><styles>${styles
    .map((s) => `<style>${s}</style>`)
    .join("")}</styles><year>2002</year><title>T</title>`;

test("cuenta estilos y géneros solo de los artistas pedidos", () => {
  const counts = new Map();
  styleCounts(master([1, 2], ["Electronic"], ["Techno", "House"]), new Set([1]), counts);
  styleCounts(master([1], ["Electronic"], ["Techno"]), new Set([1]), counts);
  styleCounts(master([3], ["Rock"], ["Punk"]), new Set([1]), counts);
  assert.deepEqual([...counts.keys()], [1]);
  assert.deepEqual(topStyles(counts.get(1)), ["Techno", "House", "Electronic"]);
});

test("decodifica entidades y descarta lo que no es música", () => {
  const counts = new Map();
  styleCounts(master([5], ["Folk, World, &amp; Country", "Non-Music"], ["Audiobook", "Cumbia"]), new Set([5]), counts);
  assert.deepEqual(topStyles(counts.get(5)), ["Cumbia", "Folk, World, & Country"]);
  // un disco que solo es audiolibro no suma al artista
  const c2 = new Map();
  styleCounts(master([6], ["Non-Music"], ["Audiobook"]), new Set([6]), c2);
  assert.equal(c2.size, 0);
  assert.equal(unxml("R&amp;B &#233; &#x41;"), "R&B é A");
});

test("estilos de cada disco pedido, en el orden de Discogs", () => {
  const xml = (id, genres, styles) => master([9], genres, styles).replace('<master id="1">', `<master id="${id}">`);
  assert.deepEqual(masterStyles(xml(7, ["Latin"], ["Cumbia", "Salsa", "Bolero", "Son"]), new Set([7])), [7, ["Cumbia", "Salsa", "Bolero", "Latin"]]);
  assert.equal(masterStyles(xml(8, ["Rock"], ["Punk"]), new Set([7])), null);
  // el primero del volcado viene pegado a la cabecera del archivo
  assert.deepEqual(masterStyles('<?xml version="1.0"?><masters>' + xml(7, ["Jazz"], []), new Set([7])), [7, ["Jazz"]]);
  assert.equal(masterStyles(xml(7, ["Non-Music"], ["Audiobook"]), new Set([7])), null);
});

test("hasta 3 estilos y el género al final, sin repetir", () => {
  const c = { s: new Map([["a", 1], ["b", 5], ["c", 3], ["d", 2]]), g: new Map([["b", 9]]) };
  assert.deepEqual(topStyles(c), ["b", "c", "d"]);
});

test("nombres para buscar en Wikidata", () => {
  assert.equal(dgName("Funk / Soul"), "funk");
  assert.equal(dgName("Cumbia"), "Cumbia");
  assert.deepEqual(dgVariants("house"), ["house", "House", "house music", "House music"]);
  assert.deepEqual(dgVariants("folk music"), ["folk music", "Folk music"]);
});
