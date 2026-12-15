// Épocas de 5 años (lustros) del mapa. El mapa nunca muestra todo el catálogo: siempre un género
// y un lustro a la vez. Los lustros se calculan con los datos (del año más antiguo al más nuevo del
// género), sin años fijos. Funciones puras: no tocan la página.

export const STEP = 5;

// clave del bloque de los temas sin año
export const SF = "sf";

/** Primer año del lustro de un año: 1997 → 1995. */
export const lustroOf = (y) => Math.floor(y / STEP) * STEP;

/** Clave de un bloque, para la URL y para compararlos: "1995" o "sf". */
export const keyOf = (b) => (b.nd ? SF : String(b.y0));

/**
 * Bloques de 5 años consecutivos, del año más antiguo al más nuevo de `items`, más un bloque
 * «Sin fecha» al final si hay temas sin año. Un bloque es { y0, y1, n, nd? }: y0 y y1 son el
 * primer y el último año, n cuántos temas cumplen `keep` (los filtros de subgénero y país) y nd
 * marca el bloque sin fecha. El rango sale de todos los items, para que no cambie con los filtros;
 * los conteos sí siguen los filtros. Los bloques del medio sin temas se incluyen (n = 0) para
 * que la línea de tiempo sea continua.
 */
// Los temas con los que se arman los lustros de un género (gen < 0: todo el catálogo). Los de artistas
// de GLOBMUSIC (d.ind) quedan fuera: se ven en todos los lustros y no deben hacer que uno vacío
// parezca tener temas.
export const lustroItems = (data, gen) => data.filter((d) => !d.ind && (gen < 0 || d.gen === gen));

export function lustros(items, keep = () => true) {
  let lo = Infinity,
    hi = -Infinity,
    nd = 0,
    hasNd = false;
  const cnt = new Map();
  for (const d of items) {
    if (!d.year) {
      hasNd = true;
      if (keep(d)) nd++;
      continue;
    }
    const k = lustroOf(d.year);
    if (k < lo) lo = k;
    if (k > hi) hi = k;
    if (keep(d)) cnt.set(k, (cnt.get(k) || 0) + 1);
  }
  const out = [];
  for (let k = lo; k <= hi; k += STEP) out.push({ y0: k, y1: k + STEP - 1, n: cnt.get(k) || 0 });
  if (hasNd) out.push({ y0: 0, y1: 0, n: nd, nd: true });
  return out;
}

/**
 * Elige el bloque que se muestra. Con `want` (clave o año) se queda con ese bloque si tiene temas;
 * si no tiene, con el más cercano en el tiempo que sí tenga. Sin `want`, el bloque con fecha con
 * más temas (el de «Sin fecha» solo si no hay otro).
 * Devuelve el índice en `blocks`, o -1 si no hay ninguno con temas.
 */
export function pickLustro(blocks, want) {
  const full = blocks.map((b, i) => [b, i]).filter(([b]) => b.n > 0);
  if (!full.length) return -1;
  const dated = full.filter(([b]) => !b.nd);
  // el más poblado con fecha (el bloque sin fecha solo si no hay otro)
  const top = () => (dated.length ? dated : full).reduce((a, c) => (c[0].n > a[0].n ? c : a))[1];
  if (want === undefined || want === null || want === "") return top();
  const w = String(want);
  if (w === SF) {
    const i = blocks.findIndex((b) => b.nd);
    return i >= 0 && blocks[i].n > 0 ? i : top();
  }
  const y = lustroOf(+w);
  if (!Number.isFinite(y) || !dated.length) return top();
  return dated.reduce((a, c) => (Math.abs(c[0].y0 - y) < Math.abs(a[0].y0 - y) ? c : a))[1];
}

/** Índice del bloque con temas siguiente (dir = 1) o anterior (dir = -1), o -1 si no hay. */
export function stepLustro(blocks, i, dir) {
  for (let j = i + dir; j >= 0 && j < blocks.length; j += dir) if (blocks[j].n > 0) return j;
  return -1;
}

/** Texto del bloque: «1995–1999» o «Sin fecha». */
export const lustroTxt = (b) => (!b ? "" : b.nd ? "Sin fecha" : `${b.y0}–${b.y1}`);
