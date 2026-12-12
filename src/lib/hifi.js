// Dónde escuchar una ficha en alta fidelidad (audio sin pérdida). El reproductor de la web es el de
// YouTube, que comprime el audio y elige la calidad según la conexión: una página no puede pedir más.
// Estos enlaces abren la búsqueda de la misma canción en servicios sin pérdida. Son búsquedas, no
// enlaces directos: no hace falta ninguna clave ni se envía nada a esos servicios hasta el clic.

export const HIFI = [
  { n: "Qobuz", q: "Sin pérdida, hasta 24 bits", u: "https://www.qobuz.com/search?q=" },
  { n: "TIDAL", q: "Sin pérdida, hasta 24 bits", u: "https://tidal.com/search?q=" },
  { n: "Apple Music", q: "Sin pérdida (Apple Lossless)", u: "https://music.apple.com/search?term=" },
  { n: "Deezer", q: "Sin pérdida (FLAC)", u: "https://www.deezer.com/search/" },
  { n: "Bandcamp", q: "Compra y descarga en FLAC, directo al artista", u: "https://bandcamp.com/search?q=" },
];

// el texto que se busca: artista y obra; un canal o una búsqueda sin obra, solo el artista.
// Se quitan los añadidos típicos de los títulos de YouTube («(Official Video)», «[HD]», «- Topic»).
export function hifiQuery({ art = "", title = "" } = {}) {
  const clean = (s) =>
    String(s)
      .replace(/\s*[([][^)\]]*(official|oficial|video|audio|lyric|letra|hd|4k|remaster|visualizer|live)[^)\]]*[)\]]/gi, "")
      .replace(/\s+-\s+topic$/i, "")
      .replace(/\s+/g, " ")
      .trim();
  const a = clean(art),
    t = clean(title);
  // títulos de YouTube «Artista - Canción»: si ya trae al artista, no se repite
  if (!t || t.toLowerCase() === a.toLowerCase()) return a;
  return t.toLowerCase().includes(a.toLowerCase()) ? t : `${a} ${t}`;
}

// [{ n, q, u }] con el enlace de búsqueda de cada servicio
export const hifiLinks = (d) => {
  const s = encodeURIComponent(hifiQuery(d));
  return s ? HIFI.map((x) => ({ ...x, u: x.u + s })) : [];
};
