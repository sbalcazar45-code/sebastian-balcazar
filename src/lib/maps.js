// Enlaces a Google Maps y Street View con las «URL de Maps» públicas de Google: abren la app o la web
// de Google Maps en una pestaña nueva, sin clave ni API de pago, y no se envía nada hasta el clic.
// Solo se usan para lugares públicos: ciudades y salas o recintos de eventos, nunca domicilios.

const f6 = (n) =>
  Number(n)
    .toFixed(6)
    .replace(/\.?0+$/, "");
const okLL = (lat, lng) => Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;

// mapa en un punto, o la búsqueda de un lugar por su nombre («Teatro Caupolicán, Santiago»)
export function gmapsUrl({ lat, lng, q } = {}) {
  if (q && String(q).trim())
    return "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(String(q).trim());
  if (!okLL(lat, lng)) return null;
  return "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(`${f6(lat)},${f6(lng)}`);
}

// la vista de calle más cercana al punto (si Google no tiene fotos ahí, muestra el mapa)
export function streetViewUrl({ lat, lng } = {}) {
  if (!okLL(lat, lng)) return null;
  return `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${f6(lat)},${f6(lng)}`;
}

// zoom de un mapa web (Mercator, teselas de 512 px) que muestra la Tierra al mismo tamaño que
// un globo de radio R píxeles: el ecuador mide 2πR en ambos
export const mercZoom = (R) => Math.log2((2 * Math.PI * R) / 512);
