// Lectura del volcado de Discogs (scripts/dg-extract.mjs) y uso de sus géneros en build-data.mjs.

// géneros de Discogs que no dicen nada del estilo musical
const SKIP = new Set(["Non-Music", "Children's", "Stage & Screen", "Brass & Military"]);
// estilos que no son música (Discogs los usa en audiolibros, cuentos, discursos…)
const SKIP_STYLE = new Set(["Audiobook", "Story", "Poetry", "Comedy", "Interview", "Speech", "Field Recording",
  "Spoken Word", "Education", "Dialogue", "Monolog", "Political", "Radioplay", "Sound Collage", "Special Effects",
  "Public Broadcast", "DJ Battle Tool", "Erotic", "Health-Fitness", "Sermon", "Promotional", "Public Service Announcement",
  "Movie Effects", "Music Video", "Concert Film", "Sport", "Technical"]);
const ENT = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
export const unxml = (s) =>
  s.replace(/&(#x[\da-f]+|#\d+|\w+);/gi, (m, e) =>
    e[0] === "#" ? String.fromCodePoint(e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : +e.slice(1)) : (ENT[e] ?? m),
  );

const tags = (xml, tag) => {
  const out = [],
    re = new RegExp(`<${tag}>([^<]+)</${tag}>`, "g");
  let m;
  while ((m = re.exec(xml))) out.push(unxml(m[1]).trim());
  return out;
};

// géneros y estilos musicales de un <master> (sin los que no son música)
function masterTags(master) {
  const g = master.match(/<genres>([\s\S]*?)<\/genres>/),
    s = master.match(/<styles>([\s\S]*?)<\/styles>/);
  return {
    genres: g ? tags(g[1], "genre").filter((x) => !SKIP.has(x)) : [],
    styles: s ? tags(s[1], "style").filter((x) => !SKIP_STYLE.has(x)) : [],
  };
}

// suma los estilos y géneros de un <master> a sus artistas principales que estén en want
export function styleCounts(master, want, counts) {
  const a = master.match(/<artists>([\s\S]*?)<\/artists>/);
  if (!a) return;
  const ids = [...a[1].matchAll(/<artist><id>(\d+)<\/id>/g)].map((m) => +m[1]).filter((id) => want.has(id));
  if (!ids.length) return;
  const { genres, styles } = masterTags(master);
  if (!genres.length && !styles.length) return;
  for (const id of new Set(ids)) {
    let c = counts.get(id);
    if (!c) counts.set(id, (c = { s: new Map(), g: new Map() }));
    for (const x of styles) c.s.set(x, (c.s.get(x) || 0) + 1);
    for (const x of genres) c.g.set(x, (c.g.get(x) || 0) + 1);
  }
}

// estilos y género de un <master> cuyo código esté en want (los discos que MusicBrainz enlaza a Discogs):
// [código, etiquetas como las de topStyles] o null
export function masterStyles(master, want) {
  const m = master.match(/<master id="(\d+)"/);
  if (!m || !want.has(+m[1])) return null;
  const { genres, styles } = masterTags(master);
  // en un solo disco no hay frecuencias: se respeta el orden en que Discogs los lista
  const top = styles.slice(0, 3);
  if (genres[0] && !top.includes(genres[0])) top.push(genres[0]);
  return top.length ? [+m[1], top] : null;
}

// hasta 3 estilos, del más frecuente al menos, y al final el género más frecuente
export function topStyles(c) {
  const by = (m) => [...m].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map((x) => x[0]);
  const out = by(c.s).slice(0, 3);
  const g = by(c.g)[0];
  if (g && !out.includes(g)) out.push(g);
  return out;
}

// Etiquetas de Discogs → géneros de Wikidata. Discogs usa nombres en inglés y algunos propios
// («Folk, World, & Country», «Funk / Soul»); se buscan en Wikidata por su nombre en inglés.
// Los que no aparecen se usan con su nombre de Discogs.
export const DG_ALIAS = {
  "Folk, World, & Country": "folk music",
  "Funk / Soul": "funk",
  "Hip Hop": "hip-hop",
  Electronic: "electronic music",
  Rock: "rock music",
  Pop: "pop music",
  Jazz: "jazz",
  Blues: "blues",
  Classical: "classical music",
  Reggae: "reggae",
  Latin: "Latin music",
  "Drum n Bass": "drum and bass",
  "Rock & Roll": "rock and roll",
  "Rhythm & Blues": "rhythm and blues",
  "Synth-pop": "synth-pop",
  "Hip-House": "hip house",
  "Prog Rock": "progressive rock",
  "Post Rock": "post-rock",
  "Psy-Trance": "psychedelic trance",
  IDM: "intelligent dance music",
  EBM: "electronic body music",
  Avantgarde: "avant-garde music",
  "Contemporary R&B": "contemporary R&B",
  "Euro House": "Euro house",
  "UK Garage": "UK garage",
  Folk: "folk music",
  "Hi NRG": "Hi-NRG",
  "Doo Wop": "doo-wop",
  Thrash: "thrash metal",
  MPB: "música popular brasileira",
  "Italo-Disco": "Italo disco",
  "Euro-Disco": "Euro disco",
  Bossanova: "bossa nova",
  "Goth Rock": "gothic rock",
  Darkwave: "dark wave",
  "Jazz-Rock": "jazz rock",
  "Post Bop": "post-bop",
  Gangsta: "gangsta rap",
  "Soul-Jazz": "soul jazz",
  "Afro-Cuban": "Afro-Cuban music",
  "Afro-Cuban Jazz": "Afro-Cuban jazz",
  "Cha-Cha": "cha-cha-chá",
  AOR: "album-oriented rock",
  "Berlin-School": "Berlin School",
  Bollywood: "filmi",
  Hindustani: "Hindustani classical music",
  NDW: "Neue Deutsche Welle",
  "Euro Trance": "Euro-trance",
};
export const dgName = (label) => DG_ALIAS[label] || label;
// formas en que el nombre puede estar en Wikidata: «house» suele ser «house music», y algunos van con mayúscula
export const dgVariants = (n) => {
  const c = (x) => x.charAt(0).toUpperCase() + x.slice(1);
  const out = [n, c(n)];
  if (!/ music$/.test(n)) out.push(n + " music", c(n) + " music");
  return out;
};
