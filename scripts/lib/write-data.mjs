// Escribe la biblioteca en public/data/ (Vite la copia a dist/data/):
//   world.json      la biblioteca completa (archivo público de datos)
//   index.json      países y conteos por género: lo único que la app descarga al abrir
//   g/<n>.json      primera parte de cada género: la app descarga solo el que se elige
//   g/<n>-<i>.json  las demás partes (i desde 1): la app las suma después, de a una
//   artists.json    artistas y sus géneros: el buscador lo descarga al usarse
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { splitWorld } from "./split.mjs";

export function writeLibrary(world, dir = "public/data") {
  const { index, genres, extra, artists } = splitWorld(world);
  rmSync(`${dir}/g`, { recursive: true, force: true });
  mkdirSync(`${dir}/g`, { recursive: true });
  writeFileSync(`${dir}/world.json`, JSON.stringify(world));
  writeFileSync(`${dir}/index.json`, JSON.stringify(index));
  writeFileSync(`${dir}/artists.json`, JSON.stringify(artists));
  genres.forEach((g, i) => writeFileSync(`${dir}/g/${i}.json`, JSON.stringify(g)));
  extra.forEach((parts, i) => parts.forEach((g, j) => writeFileSync(`${dir}/g/${i}-${j + 1}.json`, JSON.stringify(g))));
  return { genres: genres.length, parts: extra.reduce((a, p) => a + p.length, genres.length) };
}
