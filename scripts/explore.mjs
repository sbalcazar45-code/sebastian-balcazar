// Mide cuántas obras musicales de Wikidata tienen video de YouTube y lugar de origen.
const UA = "GLOBOMUSIC/0.9 (https://globomusic-ten.vercel.app)";
async function q(sparql) {
  const r = await fetch("https://query.wikidata.org/sparql", {
    method: "POST",
    headers: { "User-Agent": UA, Accept: "application/sparql-results+json", "Content-Type": "application/x-www-form-urlencoded" },
    body: "query=" + encodeURIComponent(sparql),
  });
  if (!r.ok) throw new Error(r.status + " " + (await r.text()).slice(0, 300));
  return (await r.json()).results.bindings;
}
const TYPES = { Q7366: "cancion", Q134556: "single", Q105543609: "obra musical", Q2188189: "obra musical 2", Q482994: "album", Q208569: "album de estudio" };
for (const [t, n] of Object.entries(TYPES)) {
  const t0 = Date.now();
  try {
    const b = await q(`SELECT (COUNT(DISTINCT ?s) AS ?n) WHERE { ?s wdt:P1651 ?yt; wdt:P31 wd:${t} . }`);
    console.log(n, t, b[0].n.value, (Date.now() - t0) + "ms");
  } catch (e) { console.log(n, "ERROR", e.message); }
}
try {
  const b = await q(`SELECT (COUNT(DISTINCT ?s) AS ?n) WHERE {
    VALUES ?t { wd:Q7366 wd:Q134556 wd:Q105543609 }
    ?s wdt:P1651 ?yt; wdt:P31 ?t; wdt:P175 ?a .
    { ?a wdt:P740 ?pl } UNION { ?a wdt:P19 ?pl }
    ?pl wdt:P625 ?c . }`);
  console.log("con lugar exacto del artista:", b[0].n.value);
} catch (e) { console.log("lugar ERROR", e.message); }
try {
  const b = await q(`SELECT ?s ?sL ?yt ?aL ?d ?gL ?plL ?c WHERE {
    ?s wdt:P1651 ?yt; wdt:P31 wd:Q7366; wdt:P175 ?a .
    OPTIONAL { ?s wdt:P577 ?d } OPTIONAL { ?s wdt:P136 ?g }
    OPTIONAL { { ?a wdt:P740 ?pl } UNION { ?a wdt:P19 ?pl } ?pl wdt:P625 ?c }
    SERVICE wikibase:label { bd:serviceParam wikibase:language "es,en". ?s rdfs:label ?sL. ?a rdfs:label ?aL. ?g rdfs:label ?gL. ?pl rdfs:label ?plL. }
  } LIMIT 8`);
  for (const x of b) console.log(JSON.stringify(Object.fromEntries(Object.entries(x).map(([k, v]) => [k, v.value]))));
} catch (e) { console.log("muestra ERROR", e.message); }
