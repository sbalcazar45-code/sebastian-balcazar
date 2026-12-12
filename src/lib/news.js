// Novedades de música (public/novedades.json): lanzamientos, noticias y eventos que un agente
// programado reúne cada semana y propone en un pull request (.claude/skills/novedades/SKILL.md).
// Funciones puras: la misma validación corre en las pruebas (CI) y en el navegador.

export const NEWS_VERSION = 1;
export const NEWS_TYPES = ["lanzamiento", "noticia", "evento"];
export const NEWS_MAX = 40;
// largo máximo de cada campo de texto
const LIM = { titulo: 120, texto: 420, fuente: 60, artista: 80, lugar: 80 };
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const okDay = (s) => typeof s === "string" && DAY.test(s) && !Number.isNaN(Date.parse(s + "T00:00:00Z"));

/**
 * Revisa el archivo de novedades. Devuelve la lista de problemas ([] si está bien).
 * today: "AAAA-MM-DD", para rechazar noticias y lanzamientos con fecha futura.
 */
export function validateNews(j, today) {
  const errs = [];
  if (!j || typeof j !== "object" || Array.isArray(j)) return ["no es un objeto JSON"];
  if (j.v !== NEWS_VERSION) errs.push(`versión ${j.v}, se esperaba ${NEWS_VERSION}`);
  if (j.actualizado !== null && !okDay(j.actualizado)) errs.push("«actualizado» debe ser AAAA-MM-DD o null");
  if (!Array.isArray(j.items)) return [...errs, "falta la lista «items»"];
  if (j.items.length > NEWS_MAX) errs.push(`hay ${j.items.length} novedades (máximo ${NEWS_MAX})`);
  const urls = new Set();
  j.items.forEach((x, i) => {
    const at = `novedad ${i + 1}`;
    if (!x || typeof x !== "object") return errs.push(`${at}: no es un objeto`);
    if (!NEWS_TYPES.includes(x.tipo)) errs.push(`${at}: tipo «${x.tipo}» (debe ser ${NEWS_TYPES.join(", ")})`);
    for (const [k, max] of Object.entries(LIM)) {
      const v = x[k];
      const need = k === "titulo" || k === "texto" || k === "fuente";
      if (v === undefined && !need) continue;
      if (typeof v !== "string" || !v.trim()) errs.push(`${at}: falta «${k}»`);
      else if (v.length > max) errs.push(`${at}: «${k}» pasa de ${max} caracteres`);
      else if (/[<>]/.test(v)) errs.push(`${at}: «${k}» no puede llevar < ni >`);
    }
    if (!okDay(x.fecha)) errs.push(`${at}: «fecha» debe ser AAAA-MM-DD`);
    else if (today && x.tipo !== "evento" && x.fecha > today)
      errs.push(`${at}: fecha futura en un${x.tipo === "noticia" ? "a" : ""} ${x.tipo}`);
    if (x.hasta !== undefined && (!okDay(x.hasta) || x.hasta < x.fecha))
      errs.push(`${at}: «hasta» debe ser AAAA-MM-DD y no antes de «fecha»`);
    let u = null;
    try {
      u = new URL(x.url);
    } catch (e) {}
    if (!u || u.protocol !== "https:") errs.push(`${at}: «url» debe ser un enlace https`);
    else if (urls.has(u.href)) errs.push(`${at}: enlace repetido`);
    else urls.add(u.href);
    for (const k of Object.keys(x))
      if (!["tipo", "fecha", "hasta", "url", ...Object.keys(LIM)].includes(k))
        errs.push(`${at}: campo desconocido «${k}»`);
  });
  return errs;
}

/**
 * Las novedades para mostrar: sin eventos ya pasados, eventos por fecha (los próximos primero) y lo
 * demás de lo más nuevo a lo más viejo. tipo: "" para todas.
 */
export function newsList(j, today, tipo = "") {
  const items = (j && Array.isArray(j.items) ? j.items : []).filter(
    (x) => (!tipo || x.tipo === tipo) && (x.tipo !== "evento" || (x.hasta || x.fecha) >= today),
  );
  const ev = items.filter((x) => x.tipo === "evento").sort((a, b) => a.fecha.localeCompare(b.fecha));
  const rest = items.filter((x) => x.tipo !== "evento").sort((a, b) => b.fecha.localeCompare(a.fecha));
  return tipo === "evento" ? ev : tipo ? rest : [...rest, ...ev];
}
