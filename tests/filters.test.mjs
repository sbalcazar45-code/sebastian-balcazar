// Pruebas de los filtros y el orden de la lista (src/lib/filters.js).
import { test } from "node:test";
import assert from "node:assert/strict";
import { Y0, Y1, baseMatch, isFiltered, whyText, orderItems } from "../src/lib/filters.js";

const all = { sub: "", y0: Y0, y1: Y1, country: "" };
const countryOf = (d) => d.c;

test("baseMatch filtra por años y país", () => {
  const d = { year: 1985, c: "Chile" };
  assert.equal(baseMatch(d, all, countryOf), true);
  assert.equal(baseMatch(d, { ...all, y0: 1980, y1: 1989 }, countryOf), true);
  assert.equal(baseMatch(d, { ...all, y0: 1990 }, countryOf), false);
  assert.equal(baseMatch(d, { ...all, y1: 1984 }, countryOf), false);
  assert.equal(baseMatch(d, { ...all, country: "Chile" }, countryOf), true);
  assert.equal(baseMatch(d, { ...all, country: "Perú" }, countryOf), false);
});

test("los años se comparan tal cual, también antes de 1900", () => {
  assert.equal(baseMatch({ year: 1850, c: "X" }, { ...all, y0: 1850, y1: 1854 }, countryOf), true);
  assert.equal(baseMatch({ year: 1850, c: "X" }, { ...all, y0: 1900, y1: 1904 }, countryOf), false);
});

test("el bloque sin fecha muestra solo los temas sin año", () => {
  const nd = { ...all, y0: 0, y1: 0, nd: true };
  assert.equal(baseMatch({ c: "X" }, nd, countryOf), true);
  assert.equal(baseMatch({ year: 1990, c: "X" }, nd, countryOf), false);
});

test("un tema sin año solo aparece con el rango de años completo", () => {
  const d = { c: "Chile" };
  assert.equal(baseMatch(d, all, countryOf), true);
  assert.equal(baseMatch(d, { ...all, y0: 1950 }, countryOf), false);
});

test("isFiltered y whyText", () => {
  assert.equal(isFiltered(all), false);
  assert.equal(isFiltered({ ...all, country: "Chile" }), true);
  assert.equal(isFiltered({ ...all, y0: 1995, y1: 1999 }), false); // el lustro siempre está: no cuenta
  assert.equal(isFiltered({ ...all, sub: "Techno" }), true);
  assert.equal(whyText({}, { ...all, y0: 1980, y1: 1984, country: "Chile" }), "Coincide: Chile");
});

const items = () => [
  { id: "a", year: 1990, c: "Chile" },
  { id: "b", year: 1970, c: "Chile" },
  { id: "c", c: "Perú" },
  { id: "d", year: 1980, c: "Chile" },
  { id: "e", year: 2000, c: "Perú", cur: true },
  { id: "f", year: 1975, c: "Japón" },
];
const ids = (l) => l.map((d) => d.id).join("");

test("orden por año: los sin año van al final en 'old' y en 'new'", () => {
  assert.equal(ids(orderItems(items(), "old", countryOf)), "bfdaec");
  assert.equal(ids(orderItems(items(), "new", countryOf)), "eadfbc");
});

test("orden al azar: estable con la misma semilla y distinto con otra", () => {
  // ids como los de la app (id de YouTube)
  const yt = () => ["dQw4w9WgXcQ", "kJQP7kiw5Fk", "9bZkp7q19f0", "fJ9rUzIMcZQ", "hTWKbfoikeg"].map((id) => ({ id }));
  const a = ids(orderItems(yt(), "rnd", countryOf, 0.25));
  assert.equal(ids(orderItems(yt(), "rnd", countryOf, 0.25)), a);
  const seeds = new Set(Array.from({ length: 20 }, (_, k) => ids(orderItems(yt(), "rnd", countryOf, k / 20))));
  assert.ok(seeds.size > 1);
});

test("orden relevante: curados primero y luego un país por turno", () => {
  // curados: e. Resto: Chile (b, d, a) va primero por tener más temas; Japón (f, 1975) y Perú
  // (c, sin año) empatan y quedan en el orden de su tema más antiguo
  assert.equal(ids(orderItems(items(), "rel", countryOf)), "e" + "bfc" + "d" + "a");
});

test("un tema de artista de GLOBMUSIC (★) coincide en cualquier lustro, pero respeta el país", () => {
  const d = { year: 2024, c: "Chile", ind: "mi-banda" };
  assert.equal(baseMatch(d, { ...all, y0: 1960, y1: 1964 }, countryOf), true);
  assert.equal(baseMatch(d, { ...all, nd: true }, countryOf), true);
  assert.equal(baseMatch(d, { ...all, country: "Perú" }, countryOf), false);
  assert.equal(baseMatch({ ...d, ind: undefined }, { ...all, y0: 1960, y1: 1964 }, countryOf), false);
});
