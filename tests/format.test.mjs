// Pruebas del formato compartido de la biblioteca (src/lib/format.js): lo que escriben los scripts
// tiene que leerse igual en la app.
import { test } from "node:test";
import assert from "node:assert/strict";
import { COLS, FORMAT_VERSION, MAX_GENRES, checkVersion, decodeArtists, decodeGenre } from "../src/lib/format.js";
import { splitWorld, groupArtists } from "../scripts/lib/split.mjs";
import { validateWorld, applyBlocklist } from "../scripts/lib/world.mjs";

const world = () => ({
  v: FORMAT_VERSION,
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

// Lo que la app debería ver de cada fila de world.json, leída con los nombres de COLS
const expected = (w, k) => {
  const c = COLS[k],
    P = COLS.place;
  return w[k].map((r) => ({
    id: r[c.yt ?? c.pl ?? c.ch],
    title: c.title === undefined ? undefined : r[c.title],
    art: w.artists[r[c.art]],
    place: w.places[r[c.place]][P.name],
    fam: r[c.fam],
    sub: r[c.sub] < 0 ? null : w.subs[r[c.sub]],
    qid: r[c.qid],
  }));
};

test("ida y vuelta: lo que escribe splitWorld lo lee decodeGenre sin perder datos", () => {
  const w = world();
  const { index, genres } = splitWorld(w);
  for (const k of ["songs", "albums", "chans"]) {
    const got = genres.flatMap((file, g) => {
      const lib = decodeGenre(file, index.countries);
      const name = new Map(lib.places.map((p) => [p.key, p.name]));
      return lib[k].map((x) => ({
        id: x.yt ?? x.pl ?? x.ch,
        title: x.title,
        art: x.art,
        place: name.get(x.place),
        fam: g,
        sub: x.sub,
        qid: x.qid,
      }));
    });
    const sortById = (a, b) => (a.id < b.id ? -1 : 1);
    assert.deepEqual(got.sort(sortById), expected(w, k).sort(sortById), k);
  }
});

test("los lugares llevan la misma clave en todos los géneros y marcan si son el país entero", () => {
  const { index, genres } = splitWorld(world());
  const rock = decodeGenre(genres[0], index.countries);
  const conce = rock.places.find((p) => p.name === "Concepción");
  assert.deepEqual(conce, { key: "p0", name: "Concepción", country: "Chile", lat: -36.83, lon: -73.05, whole: false });
  assert.equal(rock.places.find((p) => p.name === "Chile").whole, true);
  const elec = decodeGenre(genres[1], index.countries);
  assert.equal(elec.places[0].key, "p1");
  assert.equal(elec.places[0].country, "Alemania");
});

test("la rama principal de cada subgénero llega con nombres", () => {
  const { index, genres } = splitWorld(world());
  const elec = decodeGenre(genres[1], index.countries);
  assert.equal(elec.subRoot.get("Minimal techno"), "Techno");
  assert.equal(elec.subRoot.get("Techno"), "");
});

test("artistas: nombre, géneros como bits y género principal", () => {
  const { artists } = splitWorld(world());
  const a = decodeArtists(artists);
  assert.deepEqual(
    a.find((x) => x.name === "Ricardo Villalobos"),
    { name: "Ricardo Villalobos", bits: 0b10, main: 1 },
  );
});

test("artistas: la forma agrupada y la anterior dan lo mismo; un salto de línea no parte un nombre", () => {
  const rows = [
    ["Zeta", 0b01, 0],
    ["Alfa", 0b01, 0],
    ["Raro\nNombre", 0b11, 1],
  ];
  const g = { v: FORMAT_VERSION, g: groupArtists(rows) };
  assert.deepEqual(g.g[0], [0, 0b01, "Alfa\nZeta"]);
  const sort = (l) => l.sort((a, b) => (a.name < b.name ? -1 : 1));
  assert.deepEqual(sort(decodeArtists(g)), [
    { name: "Alfa", bits: 0b01, main: 0 },
    { name: "Raro Nombre", bits: 0b11, main: 1 },
    { name: "Zeta", bits: 0b01, main: 0 },
  ]);
  assert.deepEqual(sort(decodeArtists({ v: FORMAT_VERSION, a: rows.slice(0, 2) })), [
    { name: "Alfa", bits: 0b01, main: 0 },
    { name: "Zeta", bits: 0b01, main: 0 },
  ]);
});

test("todo archivo escrito lleva la versión del formato, y la app rechaza otras versiones", () => {
  const { index, genres, artists } = splitWorld(world());
  for (const f of [index, artists, ...genres]) assert.equal(f.v, FORMAT_VERSION);
  assert.throws(() => checkVersion({ ...index, v: FORMAT_VERSION + 1 }, "índice"), /versión de formato/);
  assert.throws(() => checkVersion(null), /no es un objeto/);
  assert.throws(() => decodeGenre({ ...genres[0], v: 0 }, index.countries), /versión de formato/);
  assert.throws(() => decodeArtists({ ...artists, v: undefined }), /versión de formato/);
  assert.match(validateWorld({ ...world(), v: FORMAT_VERSION + 1 }, {}).join(), /versión de formato/);
});

test("validación y blocklist leen las columnas de COLS", () => {
  const w = world();
  w.chans[0][COLS.chans.place] = 99;
  assert.match(validateWorld(w, {}).join(), /lugar inexistente/);
  const { world: out, removed } = applyBlocklist(world(), ["Q4", "UCyyyyyyyyyyyyyyyyyyyyyy", "aaaaaaaaaaa"]);
  assert.equal(removed, 3);
  assert.deepEqual(
    out.songs.map((r) => r[COLS.songs.qid]),
    ["Q2", "Q3"],
  );
});

test("no se puede partir una biblioteca con más géneros de los que caben en los bits", () => {
  const w = world();
  w.fam = Array.from({ length: MAX_GENRES + 1 }, (_, i) => "G" + i);
  assert.throws(() => splitWorld(w), /máximo/);
});
