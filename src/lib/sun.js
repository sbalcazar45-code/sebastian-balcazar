// Posición del sol (aproximación de baja precisión), para la línea de día y noche.
export function sunPos(dt) {
  const rad = Math.PI / 180,
    d = (dt.getTime() - Date.UTC(2000, 0, 1, 12)) / 864e5,
    g = (357.529 + 0.98560028 * d) * rad,
    q = 280.459 + 0.98564736 * d,
    L = (q + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * rad,
    e = (23.439 - 0.00000036 * d) * rad;
  const dec = Math.asin(Math.sin(e) * Math.sin(L)),
    ra = Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L)) / rad,
    gmst = (((18.697374558 + 24.06570982441908 * d) % 24) + 24) % 24;
  let lng = ra - gmst * 15;
  lng = ((lng + 540) % 360) - 180;
  return [lng, dec / rad];
}
