// Orden de los resultados del buscador: funciones puras sobre texto ya normalizado (norm de util.js).
// Primero lo idéntico, luego lo que empieza igual, lo que empieza una palabra, lo que contiene el
// texto y al final lo parecido (errores de tipeo: "violeta para", "soda estero").

// distancia de edición entre a y b, o k + 1 si pasa de k (corta apenas se sabe)
export function near(a, b, k) {
  if (Math.abs(a.length - b.length) > k) return k + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let low = i;
    for (let j = 1; j <= b.length; j++) {
      const v = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      cur.push(v);
      if (v < low) low = v;
    }
    if (low > k) return k + 1;
    prev = cur;
  }
  return prev[b.length];
}

// errores que se aceptan según el largo de lo escrito: nada en textos cortos
export const slack = (t) => (t.length >= 8 ? 2 : t.length >= 4 ? 1 : 0);

/**
 * Qué tan bien calza el texto t en n (ambos normalizados). Menor es mejor; -1 si no calza.
 * 0 idéntico · 1 empieza igual · 2 empieza una palabra · 3 lo contiene · 4 parecido
 */
export function score(t, n) {
  if (!t || !n) return -1;
  if (n === t) return 0;
  if (n.startsWith(t)) return 1;
  if (n.includes(" " + t)) return 2;
  if (n.includes(t)) return 3;
  const k = slack(t);
  if (!k) return -1;
  // se compara con cada tramo de n que empieza una palabra, del largo de t (más o menos k)
  for (let i = 0; i < n.length; i = n.indexOf(" ", i) + 1 || n.length) {
    if (i && n[i - 1] !== " ") continue;
    for (let d = -k; d <= k; d++) {
      const w = n.slice(i, i + t.length + d);
      if (w.length >= t.length - k && near(t, w, k) <= k) return 4;
    }
  }
  return -1;
}

/**
 * Los max mejores de list según score(t, key(x)); a igual nota gana el de mayor peso (weight)
 * y luego el más corto. Lo parecido (nota 4) solo entra si no hay nada mejor. fuzzy = false salta los parecidos (para listas largas, cuando ya hay
 * suficientes resultados exactos).
 */
export function rank(t, list, key, { max = 6, weight = () => 0, fuzzy = true } = {}) {
  const hits = [];
  for (const x of list) {
    const n = key(x);
    let s = score(t, n);
    if (s === 4 && !fuzzy) s = -1;
    if (s >= 0) hits.push({ x, s, w: weight(x), l: n.length });
  }
  hits.sort((a, b) => a.s - b.s || b.w - a.w || a.l - b.l);
  // lo parecido solo cuando no hay nada que calce de verdad
  const top = hits.length && hits[0].s < 4 ? hits.filter((h) => h.s < 4) : hits;
  return top.slice(0, max).map((h) => h.x);
}

// tramo de texto (sin normalizar) que coincide con t, para resaltarlo: [inicio, fin] o null
export function span(text, t) {
  if (!t) return null;
  const n = norm1(String(text));
  const i = n.indexOf(t);
  return i < 0 ? null : [i, i + t.length];
}
// normalización que conserva el largo del texto (una letra por letra, en unidades UTF-16), para que
// los índices sirvan sobre el original
const norm1 = (s) => {
  let o = "";
  for (let i = 0; i < s.length; i++) {
    const d = s[i]
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "");
    o += d.length === 1 && /[a-z0-9 ]/.test(d) ? d : " ";
  }
  return o;
};
