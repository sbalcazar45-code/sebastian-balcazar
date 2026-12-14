// Respaldo del buscador (punto C3 del backlog): cuando YouTube no responde (límite de búsquedas,
// cupo del día, caída o sin conexión) o no encuentra nada, se muestra lo más parecido de la
// biblioteca del mapa. Como el texto completo ya no calzó, se prueba también cada palabra con
// significado ("kendrick lamar en vivo" → "kendrick lamar en vivo", "kendrick", "lamar").
// Funciones puras sobre texto normalizado (norm de util.js), para probarlas sin la página.
import { rank, score } from "./rank.js";

// palabras que no identifican a un artista ni una canción
const STOP = new Set(
  (
    "los las del con por para una uno unos unas que the and feat with from live vivo oficial official " +
    "video videoclip audio letra lyrics lyric remix cover version mix musica cancion canciones tema temas " +
    "album disco completo full hd"
  ).split(" "),
);

/** El texto completo y luego sus palabras con significado (3 letras o más), las más largas primero. */
export function queryParts(t) {
  const words = [...new Set(t.split(" ").filter((w) => w.length >= 3 && !STOP.has(w)))];
  words.sort((a, b) => b.length - a.length);
  return t && !words.includes(t) ? [t, ...words] : words;
}

/**
 * Hasta `max` elementos de `list` que calzan con el texto completo o con alguna de sus palabras,
 * sin repetir: primero los del texto completo, luego los de la palabra más larga, y así.
 * Una palabra suelta solo cuenta si empieza una palabra del nombre ("zzz" no trae «Mr.Phylzzz»),
 * sin errores de tipeo: así una palabra sin sentido no llena la lista de ruido.
 * key(x) da el texto normalizado de cada elemento; weight(x) desempata (más fichas, más arriba).
 * fuzzy = false no acepta errores de tipeo (para listas largas, como todas las canciones).
 */
export function looseFind(t, list, key, { max = 5, weight, fuzzy = true } = {}) {
  const out = [];
  const seen = new Set();
  for (const [i, part] of queryParts(t).entries()) {
    const word = i > 0 || part !== t;
    const hits = rank(part, word ? list.filter((x) => score(part, key(x)) <= 2) : list, key, {
      max,
      weight,
      fuzzy: fuzzy && !word,
    });
    for (const x of hits) {
      if (seen.has(x)) continue;
      seen.add(x);
      out.push(x);
      if (out.length >= max) return out;
    }
  }
  return out;
}
