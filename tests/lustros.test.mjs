// Pruebas de las épocas de 5 años del mapa (src/lib/lustros.js).
import { test } from "node:test";
import assert from "node:assert/strict";
import { lustroOf, lustros, lustroItems, pickLustro, stepLustro, keyOf, lustroTxt, SF } from "../src/lib/lustros.js";

const it = (year, c = "Chile") => ({ year, c });

test("lustroOf redondea al múltiplo de 5 anterior", () => {
  assert.equal(lustroOf(1990), 1990);
  assert.equal(lustroOf(1994), 1990);
  assert.equal(lustroOf(1995), 1995);
  assert.equal(lustroOf(2026), 2025);
});

test("lustros va del año más antiguo al más nuevo, continuo, con sin fecha al final", () => {
  const b = lustros([it(1997), it(1981), it(1983), {}]);
  assert.deepEqual(
    b.map((x) => [keyOf(x), x.n]),
    [
      ["1980", 2],
      ["1985", 0],
      ["1990", 0],
      ["1995", 1],
      [SF, 1],
    ],
  );
  assert.equal(b[0].y1, 1984);
  assert.equal(lustroTxt(b[0]), "1980–1984");
  assert.equal(lustroTxt(b.at(-1)), "Sin fecha");
});

test("el rango sale de todos los temas y los conteos siguen los filtros", () => {
  const b = lustros([it(1960, "Perú"), it(2001), it(2003, "Perú")], (d) => d.c === "Chile");
  assert.equal(b[0].y0, 1960);
  assert.equal(b[0].n, 0);
  assert.equal(b.at(-1).y0, 2000);
  assert.equal(b.at(-1).n, 1);
});

test("sin temas no hay bloques", () => {
  assert.deepEqual(lustros([]), []);
  assert.equal(pickLustro([], "1990"), -1);
});

test("pickLustro: el pedido, el más cercano con temas o el más poblado", () => {
  const b = lustros([it(1971), it(1972), it(1973), it(1991), it(2010), {}]);
  const k = (i) => keyOf(b[i]);
  assert.equal(k(pickLustro(b)), "1970"); // sin pedido: el más poblado
  assert.equal(k(pickLustro(b, "1990")), "1990");
  assert.equal(k(pickLustro(b, 1993)), "1990"); // un año suelto va a su lustro
  assert.equal(k(pickLustro(b, "1980")), "1970"); // vacío: el más cercano con temas
  assert.equal(k(pickLustro(b, "2030")), "2010");
  assert.equal(k(pickLustro(b, SF)), SF);
  assert.equal(k(pickLustro(b, "basura")), "1970");
});

test("sin pedido no elige «Sin fecha» aunque tenga más temas", () => {
  const b = lustros([it(1990), {}, {}, {}]);
  assert.equal(keyOf(b[pickLustro(b)]), "1990");
  const solo = lustros([{}, {}]);
  assert.equal(keyOf(solo[pickLustro(solo)]), SF);
});

test("stepLustro salta los bloques vacíos", () => {
  const b = lustros([it(1970), it(1990), {}]);
  assert.equal(keyOf(b[stepLustro(b, 0, 1)]), "1990");
  assert.equal(keyOf(b[stepLustro(b, 4, -1)]), "1970");
  assert.equal(stepLustro(b, 0, -1), -1);
  assert.equal(keyOf(b[stepLustro(b, 4, 1)]), SF);
});

test("los temas de artistas de GLOBMUSIC (★) no arman ni llenan lustros", () => {
  const data = [
    { gen: 0, year: 1990 },
    { gen: 0, year: 2024, ind: "mi-banda" },
    { gen: 1, year: 1970 },
  ];
  const items = lustroItems(data, 0);
  assert.deepEqual(items, [{ gen: 0, year: 1990 }]);
  const b = lustros(items);
  assert.equal(b.length, 1, "2024 no crea un lustro vacío de otros temas");
  assert.equal(lustroItems(data, -1).length, 2);
});
