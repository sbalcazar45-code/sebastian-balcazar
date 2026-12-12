import { test } from "node:test";
import assert from "node:assert/strict";
import { gmapsUrl, streetViewUrl, mercZoom } from "../src/lib/maps.js";

test("gmapsUrl: punto, búsqueda por nombre y datos malos", () => {
  assert.equal(
    gmapsUrl({ lat: -33.45, lng: -70.666667 }),
    "https://www.google.com/maps/search/?api=1&query=-33.45%2C-70.666667",
  );
  assert.equal(
    gmapsUrl({ q: " Teatro Caupolicán, Santiago " }),
    "https://www.google.com/maps/search/?api=1&query=Teatro%20Caupolic%C3%A1n%2C%20Santiago",
  );
  assert.equal(gmapsUrl({ lat: 100, lng: 0 }), null);
  assert.equal(gmapsUrl({}), null);
});

test("streetViewUrl: vista de calle en el punto", () => {
  assert.equal(
    streetViewUrl({ lat: 40.4168, lng: -3.7038 }),
    "https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=40.4168,-3.7038",
  );
  assert.equal(streetViewUrl({ lat: 0, lng: 0 }), "https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=0,0");
  assert.equal(streetViewUrl({ lat: NaN, lng: 1 }), null);
});

test("mercZoom: el ecuador mide lo mismo en el globo y en el mapa", () => {
  assert.equal(mercZoom(512 / (2 * Math.PI)), 0);
  assert.ok(Math.abs(mercZoom(2000) - 4.6175) < 0.001);
});
