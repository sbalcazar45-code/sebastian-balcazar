// Pruebas del respaldo del buscador cuando YouTube no responde (src/lib/fallback.js).
import { test } from "node:test";
import assert from "node:assert/strict";
import { looseFind, queryParts } from "../src/lib/fallback.js";
import { norm } from "../src/lib/util.js";

test("queryParts: el texto completo y sus palabras con significado, las más largas primero", () => {
  assert.deepEqual(queryParts("kendrick lamar en vivo"), ["kendrick lamar en vivo", "kendrick", "lamar"]);
  assert.deepEqual(queryParts("soda"), ["soda"]);
  assert.deepEqual(queryParts("los del video oficial"), ["los del video oficial"]);
  assert.deepEqual(queryParts(""), []);
});

const ARTS = ["Soda Stereo", "Los Prisioneros", "Violeta Parra", "Víctor Jara", "Kendrick Lamar"].map((n) => ({
  n: norm(n),
  name: n,
}));
const names = (l) => l.map((x) => x.name);

test("looseFind: encuentra por palabra cuando el texto completo no calza", () => {
  assert.deepEqual(names(looseFind(norm("Kendrick Lamar en vivo 2024"), ARTS, (a) => a.n)), ["Kendrick Lamar"]);
  assert.deepEqual(names(looseFind(norm("prisioneros letra"), ARTS, (a) => a.n)), ["Los Prisioneros"]);
});

test("looseFind: acepta errores de tipeo salvo con fuzzy = false", () => {
  assert.deepEqual(names(looseFind(norm("violeta para karaoke"), ARTS, (a) => a.n)), ["Violeta Parra"]);
  assert.deepEqual(names(looseFind(norm("soda estero"), ARTS, (a) => a.n, { fuzzy: false })), ["Soda Stereo"]);
  assert.deepEqual(
    looseFind(norm("sodda estero"), ARTS, (a) => a.n, { fuzzy: false }),
    [],
  );
});

test("looseFind: sin repetidos, primero lo del texto completo, hasta max y con peso", () => {
  const list = [
    { n: "jara", w: 1 },
    { n: "victor jara", w: 9 },
    { n: "parra", w: 5 },
  ];
  const out = looseFind("victor jara parra", list, (x) => x.n, { weight: (x) => x.w });
  assert.equal(new Set(out).size, out.length);
  assert.deepEqual(
    out.map((x) => x.n),
    ["victor jara", "parra", "jara"],
  );
  assert.equal(looseFind("victor jara parra", list, (x) => x.n, { max: 1 }).length, 1);
  // las palabras vacías no traen resultados por sí solas
  assert.deepEqual(
    looseFind("video oficial", [{ n: "video" }], (x) => x.n),
    [],
  );
});

test("looseFind: una palabra suelta debe empezar una palabra del nombre, sin errores de tipeo", () => {
  const list = ["Mr.Phylzzz", "Zzzahara", "Alizzz", "Los Prisioneros", "Prisma"].map((n) => ({ n: norm(n), name: n }));
  assert.deepEqual(names(looseFind(norm("prisioneros zzz"), list, (x) => x.n)), ["Los Prisioneros", "Zzzahara"]);
  // el texto completo sí acepta errores de tipeo; una palabra suelta no
  assert.deepEqual(names(looseFind(norm("prisionero"), list, (x) => x.n)), ["Los Prisioneros"]);
  assert.deepEqual(
    looseFind(norm("prisionerso zzzq"), list, (x) => x.n),
    [],
  );
});
