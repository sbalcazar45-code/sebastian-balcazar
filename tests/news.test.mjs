// Pruebas de las novedades (src/lib/news.js) y del archivo que propone el agente semanal.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { newsList, validateNews, NEWS_MAX } from "../src/lib/news.js";

const ok = {
  tipo: "lanzamiento",
  titulo: "Nuevo disco",
  texto: "Resumen propio del lanzamiento.",
  fuente: "Medio",
  url: "https://example.org/a",
  fecha: "2026-12-10",
};
const file = (items, extra = {}) => ({ v: 1, actualizado: "2026-12-11", items, ...extra });

test("el archivo public/novedades.json es válido", () => {
  const j = JSON.parse(readFileSync(new URL("../public/novedades.json", import.meta.url)));
  assert.deepEqual(validateNews(j, new Date().toISOString().slice(0, 10)), []);
});

test("validateNews acepta una novedad completa y rechaza lo mal formado", () => {
  assert.deepEqual(
    validateNews(file([ok, { ...ok, url: "https://example.org/b", artista: "X", lugar: "Lima" }]), "2026-12-11"),
    [],
  );
  assert.deepEqual(validateNews({ v: 1, actualizado: null, items: [] }), []);
  const bad = (x) => validateNews(file([{ ...ok, ...x }]), "2026-12-11");
  assert.match(bad({ tipo: "rumor" })[0], /tipo/);
  assert.match(bad({ url: "http://example.org" })[0], /https/);
  assert.match(bad({ url: "javascript:alert(1)" })[0], /https/);
  assert.match(bad({ titulo: "<b>x</b>" })[0], /< ni >/);
  assert.match(bad({ texto: "x".repeat(500) })[0], /420/);
  assert.match(bad({ fecha: "10/12/2026" })[0], /fecha/);
  assert.match(bad({ fecha: "2027-01-01" })[0], /futura/);
  assert.deepEqual(bad({ tipo: "evento", fecha: "2027-01-01" }), []);
  assert.match(bad({ tipo: "evento", fecha: "2027-01-05", hasta: "2027-01-01" })[0], /hasta/);
  assert.match(bad({ foto: "x" })[0], /desconocido/);
  assert.match(bad({ fuente: "" })[0], /fuente/);
  assert.match(validateNews(file([ok, ok]))[0], /repetido/);
  assert.match(
    validateNews(file(Array.from({ length: NEWS_MAX + 1 }, (_, i) => ({ ...ok, url: ok.url + i }))))[0],
    /máximo/,
  );
  assert.match(validateNews([])[0], /objeto/);
});

test("newsList quita eventos pasados y ordena", () => {
  const j = file([
    { ...ok, fecha: "2026-12-01" },
    { ...ok, fecha: "2026-12-09", tipo: "noticia" },
    { ...ok, tipo: "evento", fecha: "2026-12-20" },
    { ...ok, tipo: "evento", fecha: "2026-12-15" },
    { ...ok, tipo: "evento", fecha: "2026-12-01" },
    { ...ok, tipo: "evento", fecha: "2026-12-05", hasta: "2026-12-12" },
  ]);
  const d = (l) => l.map((x) => x.tipo[0] + x.fecha.slice(8));
  assert.deepEqual(d(newsList(j, "2026-12-11")), ["n09", "l01", "e05", "e15", "e20"]);
  assert.deepEqual(d(newsList(j, "2026-12-11", "evento")), ["e05", "e15", "e20"]);
  assert.deepEqual(d(newsList(j, "2026-12-11", "noticia")), ["n09"]);
  assert.deepEqual(newsList(null, "2026-12-11"), []);
});
