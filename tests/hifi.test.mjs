// Pruebas de los enlaces de alta fidelidad (src/lib/hifi.js).
import { test } from "node:test";
import assert from "node:assert/strict";
import { HIFI, hifiLinks, hifiQuery } from "../src/lib/hifi.js";

test("hifiQuery arma «artista obra» y limpia los añadidos de YouTube", () => {
  assert.equal(hifiQuery({ art: "Violeta Parra", title: "Gracias a la vida" }), "Violeta Parra Gracias a la vida");
  assert.equal(hifiQuery({ art: "Soda Stereo", title: "De Música Ligera (Official Video)" }), "Soda Stereo De Música Ligera");
  assert.equal(hifiQuery({ art: "Burna Boy", title: "Burna Boy - Last Last [Official Music Video]" }), "Burna Boy - Last Last");
  assert.equal(hifiQuery({ art: "Mon Laferte - Topic", title: "Tu Falta De Querer (Audio)" }), "Mon Laferte Tu Falta De Querer");
  assert.equal(hifiQuery({ art: "Björk", title: "Björk" }), "Björk");
  assert.equal(hifiQuery({ art: "Björk" }), "Björk");
  assert.equal(hifiQuery({ art: "Queen", title: "Bohemian Rhapsody (Live Aid 1985)" }), "Queen Bohemian Rhapsody");
  assert.equal(hifiQuery(), "");
});

test("hifiLinks da un enlace https de búsqueda por servicio", () => {
  const l = hifiLinks({ art: "Los Jaivas", title: "Mira niñita" });
  assert.equal(l.length, HIFI.length);
  for (const x of l) {
    assert.match(x.u, /^https:\/\//);
    assert.ok(x.u.endsWith("Los%20Jaivas%20Mira%20ni%C3%B1ita"), x.u);
  }
  assert.deepEqual(hifiLinks({}), []);
});
