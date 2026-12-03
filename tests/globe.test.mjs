// La Tierra de WebGL tiene que calzar con el mapa de d3: misma proyección y misma rotación.
import { test } from "node:test";
import assert from "node:assert/strict";
import * as d3 from "d3";
import { viewToLonLat, sunView } from "../src/globe/math.js";

const near = (a, b, tol = 1e-6) => Math.abs(((a - b + 540) % 360) - 180) < tol;

test("viewToLonLat da el mismo lugar que d3 para cada punto del globo", () => {
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (const rot of [
    [0, 0],
    [70.67, 33.45],
    [-120, -60],
    [170, 10, 25],
  ]) {
    const proj = d3.geoOrthographic().clipAngle(90).rotate(rot).translate([0, 0]).scale(1);
    for (let i = 0; i < 200; i++) {
      const x = rnd() * 1.98 - 0.99,
        y = rnd() * 1.98 - 0.99;
      if (x * x + y * y >= 0.98) continue;
      // en d3 la pantalla crece hacia abajo; en viewToLonLat, y crece hacia arriba
      const [lon, lat] = proj.invert([x, -y]),
        [lon2, lat2] = viewToLonLat(x, y, rot);
      assert.ok(near(lon, lon2) && Math.abs(lat - lat2) < 1e-6, `rot ${rot} punto ${x},${y}`);
    }
  }
});

test("sunView apunta hacia quien mira cuando el sol está en el centro del globo", () => {
  const rot = [70.67, 33.45],
    ctr = [-70.67, -33.45],
    [x, y, z] = sunView(d3.geoRotation(rot), ctr);
  assert.ok(Math.abs(x) < 1e-9 && Math.abs(y) < 1e-9 && Math.abs(z - 1) < 1e-9);
});
