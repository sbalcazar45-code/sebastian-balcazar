// Pruebas de la validación de la biblioteca mundial y del retiro de fichas del blocklist.
import { test } from "node:test";
import assert from "node:assert/strict";
import { FORMAT_VERSION } from "../src/lib/format.js";
import { validateWorld, applyBlocklist } from "../scripts/lib/world.mjs";

const NOMIN = { songs: 1, albums: 1, chans: 1, countries: 1, places: 1 };
const sample = () => ({
  v: FORMAT_VERSION,
  built: "2026-11-30T00:00:00.000Z",
  fam: ["Rock"],
  countries: [["Chile", "CHL", "152"]],
  places: [["Concepción", 0, -36.83, -73.05]],
  artists: ["Los Tres", "Los Bunkers"],
  subs: ["Rock penquista"],
  //       yt              título        art año lugar fam sub qid
  songs: [
    ["aaaaaaaaaaa", "Déjate caer", 0, 1995, 0, 1, 0, "Q1"],
    ["bbbbbbbbbbb", "Llueve", 1, 2005, 0, 1, 0, "Q2"],
  ],
  albums: [["PLxxxxxxxxxxxx", "La espada", 0, 1995, 0, 1, 0, "Q3"]],
  //       canal        art lugar fam sub qid del artista
  chans: [["UCyyyyyyyyyyyyyyyyyyyyyy", 1, 0, 1, 0, "Q4"]],
});

test("una biblioteca completa pasa la validación", () => {
  assert.deepEqual(validateWorld(sample(), NOMIN), []);
});

test("rechaza bibliotecas incompletas o cortadas", () => {
  assert.match(validateWorld(null, NOMIN)[0], /no es un objeto/);
  const w = sample();
  delete w.songs;
  assert.match(validateWorld(w, NOMIN).join(), /falta la lista songs/);
  assert.match(validateWorld(sample()).join(), /songs: 2 \(mínimo 20000\)/); // mínimos reales
});

test("rechaza fichas que apuntan a un artista o lugar inexistente", () => {
  const w = sample();
  w.songs[0][2] = 99;
  assert.match(validateWorld(w, NOMIN).join(), /artista inexistente/);
  const v = sample();
  v.chans[0][2] = -1;
  assert.match(validateWorld(v, NOMIN).join(), /lugar inexistente/);
});

test("el blocklist retira fichas por ID de YouTube o de Wikidata", () => {
  const { world, removed } = applyBlocklist(sample(), ["aaaaaaaaaaa", "Q3", "UCyyyyyyyyyyyyyyyyyyyyyy"]);
  assert.equal(removed, 3);
  assert.deepEqual(
    world.songs.map((s) => s[1]),
    ["Llueve"],
  );
  assert.equal(world.albums.length, 0);
  assert.equal(world.chans.length, 0);
  const byArtist = applyBlocklist(sample(), ["Q4"]);
  assert.equal(byArtist.removed, 1); // canal retirado por el QID del artista
});

test("con el blocklist vacío no cambia nada", () => {
  const w = sample();
  const { world, removed } = applyBlocklist(w, []);
  assert.equal(removed, 0);
  assert.equal(world, w);
});

test("subRoot es opcional pero, si viene, debe coincidir con subs", () => {
  assert.deepEqual(validateWorld({ ...sample(), subRoot: [-1] }, NOMIN), []);
  assert.match(validateWorld({ ...sample(), subRoot: [] }, NOMIN).join(), /subRoot/);
  assert.match(validateWorld({ ...sample(), subRoot: [5] }, NOMIN).join(), /subRoot/);
  assert.match(validateWorld({ ...sample(), subRoot: "x" }, NOMIN).join(), /subRoot/);
});
