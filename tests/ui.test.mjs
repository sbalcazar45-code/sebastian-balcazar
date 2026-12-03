// Pruebas de las partes puras de los paneles (src/ui/).
import { test } from "node:test";
import assert from "node:assert/strict";
import { checkMember } from "../src/ui/member.js";
import { freesoundUrl, soundKeywords } from "../src/ui/sounds.js";
import { currentTheme } from "../src/ui/theme.js";
import { GEN } from "../src/data/genres.js";
import { SND_GEN, SND_SUB } from "../src/data/sounds.js";

test("checkMember pide un correo válido y el país", () => {
  assert.match(checkMember({ email: "sin-arroba", country: "Chile" }), /correo/);
  assert.match(checkMember({ email: "a@b", country: "Chile" }), /correo/);
  assert.match(checkMember({ email: "a b@c.cl", country: "Chile" }), /correo/);
  assert.equal(checkMember({ email: "ana@correo.cl", country: "" }), "Elige tu país.");
  assert.equal(checkMember({ email: "ana@correo.cl", country: "Chile" }), "");
});

test("freesoundUrl codifica la búsqueda", () => {
  assert.equal(freesoundUrl("drum & bass"), "https://freesound.org/search/?q=drum%20%26%20bass");
});

test("soundKeywords: hasta 9, sin repetir, y las del subgénero primero", () => {
  for (let g = 0; g < GEN.length; g++) {
    const kw = soundKeywords(g, "");
    assert.ok(kw.length <= 9, GEN[g].n);
    assert.equal(new Set(kw.map(([, en]) => en)).size, kw.length, GEN[g].n);
  }
  const sub = Object.keys(SND_SUB).find((s) => GEN.some((g) => g.s.includes(s)));
  const g = GEN.findIndex((x) => x.s.includes(sub));
  assert.deepEqual(soundKeywords(g, sub)[0], SND_SUB[sub][0]);
  // sin límite aparecen también todas las palabras del género
  const all = new Set(soundKeywords(g, "", 1000).map(([, en]) => en));
  for (const [, en] of SND_GEN[g]) assert.ok(all.has(en), en);
});

test("currentTheme usa el tema elegido y, si no hay, el del sistema", () => {
  const sysLight = { matches: true },
    sysDark = { matches: false };
  assert.equal(currentTheme({ dataset: {} }, sysLight), "light");
  assert.equal(currentTheme({ dataset: {} }, sysDark), "dark");
  assert.equal(currentTheme({ dataset: { theme: "dark" } }, sysLight), "dark");
  assert.equal(currentTheme({ dataset: { theme: "light" } }, sysDark), "light");
});
