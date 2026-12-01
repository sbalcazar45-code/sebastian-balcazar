// Pruebas de la partición de la biblioteca por género.
import { test } from "node:test";
import assert from "node:assert/strict";
import { splitWorld } from "../scripts/lib/split.mjs";

const world = () => ({
  v: 1,
  built: "2026-12-01T00:00:00.000Z",
  source: "Wikidata (CC0)",
  fam: ["Rock", "Electrónica"],
  countries: [
    ["Chile", "CHL", "152"],
    ["Alemania", "DEU", "276"],
  ],
  places: [
    ["Concepción", 0, -36.83, -73.05],
    ["Berlín", 1, 52.52, 13.4],
    ["Chile", 0, -33.4, -70.6],
  ],
  artists: ["Los Tres", "Ricardo Villalobos", "Los Bunkers"],
  subs: ["Rock penquista", "Minimal techno", "Techno"],
  subRoot: [-1, 2, -1],
  songs: [
    ["aaaaaaaaaaa", "Déjate caer", 0, 1995, 0, 0, 0, "Q1"],
    ["bbbbbbbbbbb", "Dexter on Dope", 1, 2003, 1, 1, 1, "Q2"],
    ["ccccccccccc", "Llueve", 2, 2005, 2, 0, -1, "Q3"],
  ],
  albums: [["PLxxxxxxxxxxxx", "Alcachofa", 1, 2003, 1, 1, 1, "Q4"]],
  chans: [["UCyyyyyyyyyyyyyyyyyyyyyy", 0, 0, 0, 0, "Q5"]],
});

// Rearma las filas de un archivo por género con nombres, para compararlas con las originales
const expand = (f) => ({
  songs: f.songs.map((r) => [r[0], f.artists[r[2]], f.places[r[4]][0], r[6] < 0 ? null : f.subs[r[6]]]),
  albums: f.albums.map((r) => [r[0], f.artists[r[2]], f.places[r[4]][0], f.subs[r[6]]]),
  chans: f.chans.map((r) => [r[0], f.artists[r[1]], f.places[r[2]][0], f.subs[r[4]]]),
});

test("cada género lleva solo sus fichas, con artistas, lugares y subgéneros renumerados", () => {
  const { genres } = splitWorld(world());
  assert.equal(genres.length, 2);
  const [rock, elec] = genres;
  assert.deepEqual(expand(rock), {
    songs: [
      ["aaaaaaaaaaa", "Los Tres", 0, "Rock penquista"],
      ["ccccccccccc", "Los Bunkers", 2, null],
    ],
    albums: [],
    chans: [["UCyyyyyyyyyyyyyyyyyyyyyy", "Los Tres", 0, "Rock penquista"]],
  });
  assert.deepEqual(expand(elec), {
    songs: [["bbbbbbbbbbb", "Ricardo Villalobos", 1, "Minimal techno"]],
    albums: [["PLxxxxxxxxxxxx", "Ricardo Villalobos", 1, "Minimal techno"]],
    chans: [],
  });
  // los lugares guardan su índice global, nombre, país y coordenadas
  assert.deepEqual(elec.places, [[1, "Berlín", 1, 52.52, 13.4]]);
  assert.deepEqual(rock.artists, ["Los Tres", "Los Bunkers"]);
});

test("la rama principal se traslada aunque no tenga fichas propias en el género", () => {
  const elec = splitWorld(world()).genres[1];
  assert.deepEqual(elec.subs, ["Minimal techno", "Techno"]);
  assert.deepEqual(elec.subRoot, [1, -1]);
  const sinRamas = world();
  delete sinRamas.subRoot;
  assert.equal(splitWorld(sinRamas).genres[1].subRoot, undefined);
});

test("el índice trae países y conteos; la lista de artistas, sus géneros", () => {
  const { index, artists } = splitWorld(world());
  assert.deepEqual(index.counts, [
    { songs: 2, albums: 0, chans: 1 },
    { songs: 1, albums: 1, chans: 0 },
  ]);
  assert.deepEqual(index.countries, world().countries);
  assert.equal(index.built, world().built);
  assert.equal(index.songs, undefined, "el índice no lleva fichas");
  // [nombre, géneros en bits, género con más fichas]
  assert.deepEqual(artists.a, [
    ["Los Tres", 0b01, 0],
    ["Los Bunkers", 0b01, 0],
    ["Ricardo Villalobos", 0b10, 1],
  ]);
});

test("no se pierde ni se duplica ninguna ficha", () => {
  const w = world();
  const { genres } = splitWorld(w);
  for (const k of ["songs", "albums", "chans"])
    assert.equal(
      genres.reduce((a, g) => a + g[k].length, 0),
      w[k].length,
    );
});

test("el género principal de un artista es donde tiene más fichas", () => {
  const w = world();
  // Los Tres: 1 canción y 1 canal en Rock, 2 discos en Electrónica y 1 canción más
  w.albums.push(
    ["PLzzzzzzzzzzzz", "Remixes", 0, 2010, 0, 1, 1, "Q6"],
    ["PLwwwwwwwwwwww", "Remixes 2", 0, 2011, 0, 1, 1, "Q7"],
  );
  w.songs.push(["ddddddddddd", "Otro remix", 0, 2012, 0, 1, 1, "Q8"]);
  const t = splitWorld(w).artists.a.find((a) => a[0] === "Los Tres");
  assert.deepEqual(t, ["Los Tres", 0b11, 1]);
});
