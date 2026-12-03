// Búsqueda en lenguaje natural ("rock de Concepción años 90"): convierte el texto en filtros.
// Función pura: el vocabulario (subgéneros, ciudades, países, gentilicios, sinónimos y artistas)
// se le pasa como argumento, así se prueba sin la página ni los datos descargados.
import { norm } from "./util.js";

// si la palabra o frase w aparece completa en el texto t (ambos ya normalizados)
export const has = (t, w) => (" " + t + " ").includes(" " + w + " ");
const cut = (t, n) => (" " + t + " ").replace(" " + n + " ", " ").trim();

// subgéneros de todos los géneros como [subgénero, índice del género], los más largos primero
// para que "rock alternativo" gane sobre "rock"
export const subsByLength = (gen) =>
  gen.flatMap((g, i) => g.s.map((s) => [s, i])).sort((a, b) => b[0].length - a[0].length);

/**
 * Devuelve { subs, gens, city, country, y0, y1, art? }:
 * - y0 a y1: la década ("1985", "1980s", "los 80", "años 90"), o 0 si no hay
 * - subs y gens: subgéneros encontrados y sus géneros; sin subgéneros, géneros por sinónimo
 * - city: clave de la ciudad, o country: país (por nombre o por gentilicio, "chilena")
 * - art: id del tema de un artista, solo si no se encontró nada más
 * voc: { subsByLen, cityByLen: [clave, [nombre, país, ...]][], countries, adj: {prefijo: país},
 *        famSyn: [índice, palabras][], findArt(texto) => id | undefined }
 */
export function parseQuery(raw, voc) {
  let t = norm(raw);
  const out = { subs: [], gens: [], city: "", country: "", y0: 0, y1: 0 };
  let m = t.match(/\b(19[0-9]{2}|20[0-2][0-9])s?\b/);
  if (m) {
    const y = +m[1],
      d = y - (y % 10);
    out.y0 = d;
    out.y1 = d + 9;
    t = t.replace(m[0], " ");
  } else if ((m = t.match(/\b(?:anos|decada de los|decada del|los)?\s*([2-9]0)s?\b/))) {
    const d = 1900 + +m[1];
    out.y0 = d;
    out.y1 = d + 9;
    t = t.replace(m[0], " ");
  }
  for (const [s, i] of voc.subsByLen) {
    const n = norm(s);
    if (has(t, n)) {
      out.subs.push(s);
      out.gens.push(i);
      t = cut(t, n);
    }
  }
  for (const [k, c] of voc.cityByLen) {
    const n = norm(c[0].split(",")[0]);
    if (n.length > 2 && has(t, n)) {
      out.city = k;
      t = cut(t, n);
      break;
    }
  }
  if (!out.city) {
    for (const c of voc.countries) {
      const n = norm(c);
      if (has(t, n)) {
        out.country = c;
        t = cut(t, n);
        break;
      }
    }
  }
  if (!out.city && !out.country) {
    for (const w of t.split(" ")) {
      const hit = Object.entries(voc.adj).find(([a]) => w.startsWith(a));
      if (hit) {
        out.country = hit[1];
        break;
      }
    }
  }
  if (!out.subs.length) {
    for (const [i, ws] of voc.famSyn) {
      if (ws.some((w) => has(t, w))) out.gens.push(i);
    }
  }
  if (!out.subs.length && !out.gens.length && !out.city && !out.country && !out.y0 && t.length > 2) {
    const a = voc.findArt(t);
    if (a) out.art = a;
  }
  return out;
}
