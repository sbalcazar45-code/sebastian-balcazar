// Subgéneros de un género, ordenados en ramas: «Minimal techno» y «Dub techno» cuelgan de «Techno».
// Si la biblioteca trae la rama principal de cada subgénero (subRoot, sacada de «subclase de» en Wikidata),
// se usa esa. Para las etiquetas que no la traen, la rama se deduce del nombre:
// una etiqueta cuelga de otra si contiene su nombre al final («Deep house» → «House»)
// o al principio («Techno de Detroit» → «Techno»). Si varias terminan en la misma palabra
// («Black metal», «Death metal», «Heavy metal»), se agrupan bajo esa palabra aunque no exista como etiqueta.
import { norm } from "./util.js";

// Clave para comparar etiquetas: sin tildes, sin guiones y sin «Música (de)» al principio.
// «Música house» y «House» son la misma; «Synth-pop» y «Synth pop» también.
export const subKey = (label) =>
  norm(label)
    .replace(/^musica (de )?/, "")
    .trim();

// Etiquetas que solo repiten el nombre del género: no son un subgénero («Música electrónica» en Electrónica).
const GENERIC = [
  ["folclorica", "folk", "folclore", "folklore", "tradicional", "folclor y cancion"],
  ["rock"],
  ["pop", "popular"],
  ["hip hop", "rap", "rapear", "urbano", "urbana", "cultura hip hop"],
  ["funk soul y afrobeat"],
  ["electronica", "baile electronica"],
  ["tropical", "cumbia y tropical"],
  ["tango"],
  ["bolero son y salsa"],
  ["samba y mpb"],
  ["reggae y ska"],
  ["jazz y blues"],
  ["clasica", "clasica y opera"],
  ["country"],
  [],
];
// Etiquetas de Wikidata que no son géneros musicales (cine, comedia, televisión, literatura…).
// Nunca se muestran como subgénero; la ficha queda en «General» de su género.
// Se mantienen los que sí son música aunque nombren otro arte: teatro musical, música cinematográfica, etc.
const NOT_MUSIC =
  /^(cine|pelicula|comedia|estrado|satira|teatro|television|german television|video|anime|manga|literatura|libro|ficcion|ciencia ficcion|poesia$|poesia lirica|arte publico|retransmision)|podcast|videoblog|videojuego$/;
export const isNotMusic = (label) => {
  const k = norm(label); // nombre completo: «Música cinematográfica» es música, «Cine de acción» no
  return NOT_MUSIC.test(k) && !/music|musica|cancion|song/.test(k);
};
export const isGeneric = (label, gen, famName = "") => {
  if (!label) return true;
  const k = subKey(label);
  return !k || k === subKey(famName) || (GENERIC[gen] || []).includes(k) || isNotMusic(label);
};

// Nombres genéricos de cualquier familia («pop», «hip hop»): no forman ramas virtuales en otra familia.
const ANY_GENERIC = GENERIC.flat();

// Palabras finales que no nombran un estilo («Rock alternativo», «Rap francés»): no forman rama.
const NOT_HEAD = new Set(
  (
    "de del la el los las the and y new nueva nuevo old alternativo alternativa progresivo progresiva " +
    "independiente contemporaneo contemporanea contemporania moderno moderna clasico clasica tradicional " +
    "experimental latino latina frances francesa britanico britanica americano americana sinfonico sinfonica " +
    "cristiano cristiana romantico romantica argentino argentina chileno chilena mexicano mexicana peruano " +
    "peruana colombiano colombiana espanol espanola aleman alemana italiano italiana japones japonesa " +
    "music musica core"
  ).split(" "),
);
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const isAffix = (k, p) => k !== p && (k.endsWith(" " + p) || k.startsWith(p + " "));

/**
 * Arma el árbol de subgéneros de un género.
 * @param {Map<string, number>} counts etiqueta → cantidad de fichas (todas las del género)
 * @param {number} gen índice de la familia
 * @param {string} famName nombre de la familia
 * @param {Map<string, string>} [hint] etiqueta → su rama principal según Wikidata ("" = es principal)
 * @returns {{ roots: string[], kids: Map<string, string[]>, nodeOf: Map<string, string>, members: (node: string) => Set<string> }}
 *   roots: ramas principales; kids: ramas hijas de cada una; nodeOf: etiqueta → nodo;
 *   members(nodo): etiquetas que incluye (una rama principal incluye las de sus hijas).
 */
export function buildTree(counts, gen, famName, hint = null) {
  // 1. agrupar etiquetas con la misma clave; el nombre del nodo es la etiqueta más usada
  const groups = new Map(); // clave → { label, n, labels }
  for (const [label, n] of counts) {
    if (isGeneric(label, gen, famName)) continue;
    const k = subKey(label);
    let g = groups.get(k);
    if (!g) groups.set(k, (g = { label, n: 0, best: -1, labels: new Set() }));
    g.labels.add(label);
    g.n += n;
    if (n > g.best) {
      g.best = n;
      g.label = label;
    }
  }
  // 1b. ramas según Wikidata: clave → clave de su rama principal ("" = es principal)
  const hinted = new Map();
  if (hint) {
    const raw = new Map();
    for (const [k, g] of groups) {
      const l = [...g.labels].find((x) => hint.has(x));
      if (l === undefined) continue;
      const r = hint.get(l);
      raw.set(k, r && !isGeneric(r, gen, famName) && subKey(r) !== k ? r : "");
    }
    for (const [k, r] of raw) {
      if (!r) {
        hinted.set(k, "");
        continue;
      }
      const rk = subKey(r);
      if (!groups.has(rk)) groups.set(rk, { label: r, n: 0, best: 0, labels: new Set() });
      if (!raw.has(rk)) hinted.set(rk, "");
      hinted.set(k, rk);
    }
  }
  const keys = [...groups.keys()];
  // 2. ramas virtuales: palabra final compartida por 3 o más etiquetas («metal»)
  const heads = new Map();
  for (const k of keys) {
    const w = k.split(" ");
    if (w.length < 2 || hinted.has(k)) continue;
    const h = w.at(-1);
    if (h.length < 3 || NOT_HEAD.has(h) || ANY_GENERIC.some((g) => g === h || g.endsWith(" " + h))) continue;
    heads.set(h, (heads.get(h) || 0) + 1);
  }
  for (const [h, n] of heads)
    if (n >= 3 && !groups.has(h)) {
      groups.set(h, { label: cap(h), n: 0, best: 0, labels: new Set() });
      keys.push(h);
    }
  // 3. padre directo: la clave más larga que aparece al final (o, si no, al principio)
  const parent = new Map();
  for (const k of keys) {
    if (hinted.has(k)) {
      if (hinted.get(k)) parent.set(k, hinted.get(k));
      continue;
    }
    let best = null,
      score = -1;
    for (const p of keys) {
      if (!isAffix(k, p)) continue;
      const s = p.length * 2 + (k.endsWith(" " + p) ? 1 : 0);
      if (s > score) {
        score = s;
        best = p;
      }
    }
    if (best) parent.set(k, best);
  }
  // 4. solo dos niveles: cada clave cuelga de su raíz
  const rootOf = (k) => {
    let r = k;
    for (let i = 0; i < 10 && parent.has(r); i++) r = parent.get(r);
    return r;
  };
  const kidsK = new Map();
  for (const k of keys) {
    const r = rootOf(k);
    if (r !== k) {
      if (!kidsK.has(r)) kidsK.set(r, []);
      kidsK.get(r).push(k);
    }
  }
  const total = (k) => groups.get(k).n + (kidsK.get(k) || []).reduce((a, c) => a + groups.get(c).n, 0);
  const byN = (a, b) => total(b) - total(a) || a.localeCompare(b);
  const rootsK = keys.filter((k) => rootOf(k) === k && total(k) > 0).sort(byN);
  const L = (k) => groups.get(k).label;
  const nodeOf = new Map();
  const own = new Map();
  for (const k of keys) {
    own.set(L(k), groups.get(k).labels);
    for (const label of groups.get(k).labels) nodeOf.set(label, L(k));
  }
  const kids = new Map(
    rootsK.map((r) => [L(r), (kidsK.get(r) || []).sort((a, b) => groups.get(b).n - groups.get(a).n).map(L)]),
  );
  const members = (node) => {
    const s = new Set(own.get(node) || [node]);
    for (const c of kids.get(node) || []) for (const l of own.get(c)) s.add(l);
    return s;
  };
  return { roots: rootsK.map(L), kids, nodeOf, members };
}

// Nombre para mostrar: «Música house» → «House». La etiqueta original se usa para filtrar.
export const nice = (label) => cap(String(label).replace(/^música (de )?/i, ""));

// Nombre corto para la URL: «Hip hop y urbano» → «hip-hop-y-urbano».
export const slug = (s) => norm(s).replace(/ /g, "-");
