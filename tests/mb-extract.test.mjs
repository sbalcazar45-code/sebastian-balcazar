// Prueba de scripts/mb-extract.mjs con tablas del volcado de MusicBrainz de juguete.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";

// cada fila con las columnas que lee el script en su posición; el resto con \N
const row = (cols, n) => Array.from({ length: n }, (_, i) => (i in cols ? String(cols[i]) : "\\N")).join("\t");
const T = {
  url: [
    row({ 0: 1, 2: "https://www.youtube.com/watch?v=aaaaaaaaaaa" }, 5),
    row({ 0: 2, 2: "https://www.youtube.com/watch?v=bbbbbbbbbbb" }, 5),
    row({ 0: 3, 2: "https://www.wikidata.org/wiki/Q111" }, 5),
    row({ 0: 4, 2: "https://www.discogs.com/master/555-Disco" }, 5),
    row({ 0: 5, 2: "https://www.discogs.com/artist/77" }, 5),
  ],
  l_recording_url: [row({ 2: 10, 3: 1 }, 6), row({ 2: 11, 3: 2 }, 6)],
  l_artist_url: [row({ 2: 30, 3: 5 }, 6)],
  l_area_url: [],
  l_area_area: [],
  link: [],
  link_type: [],
  // grabación 10 sale en la publicación 50 (disco 60, con Wikidata y Discogs); la 11 en la 51 (disco 61, sin enlaces)
  l_release_group_url: [row({ 2: 60, 3: 3 }, 6), row({ 2: 60, 3: 4 }, 6)],
  recording: [row({ 0: 10, 2: "Tema uno", 3: 20 }, 8), row({ 0: 11, 2: "Tema dos", 3: 20 }, 8)],
  release_country: [row({ 0: 50, 2: 1999 }, 5)],
  release_unknown_country: [],
  track: [row({ 2: 10, 3: 40 }, 12), row({ 2: 11, 3: 41 }, 12)],
  medium: [row({ 0: 40, 1: 50 }, 8), row({ 0: 41, 1: 51 }, 8)],
  release: [row({ 0: 50, 4: 60 }, 14), row({ 0: 51, 4: 61 }, 14)],
  artist_credit_name: [row({ 0: 20, 1: 0, 2: 30 }, 6)],
  artist: [row({ 0: 30, 2: "Artista", 10: 1, 11: 90 }, 20)],
  area: [row({ 0: 90, 2: "Chile", 3: 1 }, 10)],
};

test("saca las grabaciones con sus discos enlazados a Wikidata y Discogs", () => {
  const dir = mkdtempSync(join(tmpdir(), "mbdump-"));
  try {
    for (const [t, rows] of Object.entries(T)) writeFileSync(join(dir, t), rows.join("\n") + (rows.length ? "\n" : ""));
    const out = join(dir, "mb.json");
    execFileSync(process.execPath, ["scripts/mb-extract.mjs", dir, out], { stdio: "pipe" });
    const mb = JSON.parse(readFileSync(out, "utf8"));
    assert.deepEqual(mb.artists, [["Artista", null, 0, 1, 77]]);
    assert.deepEqual(mb.rgs, [["Q111", 555]]);
    const byYt = Object.fromEntries(mb.recs.map((r) => [r[0], r]));
    assert.deepEqual(byYt.aaaaaaaaaaa, ["aaaaaaaaaaa", "Tema uno", 0, 1999, [0]]);
    // sin discos enlazados no lleva la quinta columna
    assert.deepEqual(byYt.bbbbbbbbbbb, ["bbbbbbbbbbb", "Tema dos", 0, 0]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
