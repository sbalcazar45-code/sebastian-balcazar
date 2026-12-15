// Filtros y orden de la lista: qué temas coinciden con los años y el país elegidos, por qué
// coinciden y en qué orden se muestran. Funciones puras: reciben el estado y no tocan la página.
import { nice } from "./subgenres.js";

// rango completo de años del filtro
export const Y0 = 1900,
  Y1 = 2026;

// años y país (el género y el subgénero se filtran aparte, con el árbol de subgéneros).
// El mapa muestra un lustro a la vez (src/lib/lustros.js): st.nd elige los temas sin año; si no,
// un tema sin año solo aparece con el rango de años completo.
// Los temas de artistas de GLOBMUSIC (d.ind, pin ★) están en todos los lustros: son música de hoy y
// el lustro no debe esconderlos.
export const baseMatch = (d, st, countryOf) =>
  (d.ind || (st.nd ? !d.year : d.year ? d.year >= st.y0 && d.year <= st.y1 : st.y0 === Y0 && st.y1 === Y1)) &&
  (!st.country || countryOf(d) === st.country);

// si hay algún filtro activo además del género y el lustro, que siempre están
export const isFiltered = (st) => !!st.sub || !!st.country;

// texto "Coincide: ..." que explica por qué un tema está en la lista
export const whyText = (d, st) => {
  const p = [];
  if (st.sub) p.push(nice(d.sub));
  if (st.country) p.push(st.country);
  return "Coincide: " + p.join(", ");
};

// Ordena arr en su lugar y lo devuelve. sort: "old" (más antiguos), "new" (más nuevos),
// "rnd" (al azar, estable para una misma semilla entre 0 y 1) o "rel" (cualquier otro valor):
// primero los curados y, dentro de cada grupo, un tema de cada país por turno, del más antiguo al
// más nuevo, empezando por los países con más temas.
export function orderItems(arr, sort, countryOf, seed = 0) {
  const ya = (d) => d.year || 9999;
  if (sort === "old") return arr.sort((a, b) => ya(a) - ya(b));
  if (sort === "new") return arr.sort((a, b) => (b.year || 0) - (a.year || 0));
  if (sort === "rnd") {
    const h = (s) => {
      let x = 0;
      for (const c of s) x = (x * 31 + c.charCodeAt(0) + seed * 1e6) % 1e9;
      return x;
    };
    return arr.sort((a, b) => h(a.id) - h(b.id));
  }
  const mix = (list) => {
    const by = new Map();
    list
      .sort((a, b) => ya(a) - ya(b))
      .forEach((d) => {
        const c = countryOf(d);
        if (!by.has(c)) by.set(c, []);
        by.get(c).push(d);
      });
    const qs = [...by.values()].sort((a, b) => b.length - a.length),
      out = [];
    let i = 0,
      more = true;
    while (more) {
      more = false;
      for (const q of qs)
        if (i < q.length) {
          out.push(q[i]);
          more = true;
        }
      i++;
    }
    return out;
  };
  return mix(arr.filter((d) => d.cur)).concat(mix(arr.filter((d) => !d.cur)));
}
