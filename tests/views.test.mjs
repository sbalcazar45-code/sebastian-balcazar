// Pruebas del registro de vistas que se cierran (src/ui/views.js): Escape cierra la de más arriba y
// el logo las cierra todas.
import { test } from "node:test";
import assert from "node:assert/strict";
import { registerView, closeTop, closeAll, openViews } from "../src/ui/views.js";

const open = new Set(["ficha", "lugar", "búsqueda"]);
const view = (name, order) =>
  registerView({ name, order, isOpen: () => open.has(name), close: () => open.delete(name) });
view("lugar", 20);
view("ficha", 60);
view("búsqueda", 50);
view("calles", 80);

test("openViews lista las abiertas de arriba hacia abajo", () => {
  assert.deepEqual(openViews(), ["ficha", "búsqueda", "lugar"]);
});

test("closeTop cierra una a la vez, la de más prioridad", () => {
  assert.equal(closeTop(), "ficha");
  assert.equal(closeTop(), "búsqueda");
  assert.deepEqual(openViews(), ["lugar"]);
});

test("closeAll cierra todas y closeTop ya no tiene nada que cerrar", () => {
  open.add("calles");
  open.add("ficha");
  assert.deepEqual(closeAll(), ["calles", "ficha", "lugar"]);
  assert.deepEqual(openViews(), []);
  assert.equal(closeTop(), "");
});
