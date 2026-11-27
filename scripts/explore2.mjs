const UA = "GLOBOMUSIC/0.9 (https://globomusic-ten.vercel.app) explore";
async function q(s){const r=await fetch("https://query.wikidata.org/sparql",{method:"POST",headers:{"User-Agent":UA,Accept:"application/sparql-results+json","Content-Type":"application/x-www-form-urlencoded"},body:"query="+encodeURIComponent(s)});if(!r.ok)throw new Error(r.status+" "+(await r.text()).slice(-200));return (await r.json()).results.bindings}
const GROUPS="wd:Q215380 wd:Q5741069 wd:Q2088357 wd:Q9212979";
const OCC="wd:Q177220 wd:Q639669 wd:Q488205 wd:Q2252262 wd:Q36834 wd:Q855091 wd:Q130857 wd:Q753110 wd:Q1415090";
for (const [n,s] of [
 ["grupos con canal", `SELECT (COUNT(DISTINCT ?a) AS ?n) WHERE { VALUES ?t { ${GROUPS} } ?a wdt:P31 ?t; wdt:P2397 ?ch . }`],
 ["personas músicas con canal", `SELECT (COUNT(DISTINCT ?a) AS ?n) WHERE { VALUES ?o { ${OCC} } ?a wdt:P106 ?o; wdt:P2397 ?ch . }`],
 ["álbumes con playlist", `SELECT (COUNT(DISTINCT ?a) AS ?n) WHERE { ?a wdt:P4300 ?pl; wdt:P31 wd:Q482994 . }`],
 ["Chile: músicos con canal", `SELECT (COUNT(DISTINCT ?a) AS ?n) WHERE { VALUES ?o { ${OCC} } ?a wdt:P106 ?o; wdt:P2397 ?ch; wdt:P27 wd:Q298 . }`],
 ["Chile: grupos con canal", `SELECT (COUNT(DISTINCT ?a) AS ?n) WHERE { VALUES ?t { ${GROUPS} } ?a wdt:P31 ?t; wdt:P2397 ?ch; wdt:P495 wd:Q298 . }`],
]) { const t0=Date.now(); try { const b=await q(s); console.log(n, b[0].n.value, (Date.now()-t0)+"ms") } catch(e) { console.log(n,"ERROR",e.message) } }
