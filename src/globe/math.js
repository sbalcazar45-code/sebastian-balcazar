// Cuentas del globo sin WebGL ni imágenes, para poder probarlas (tests/globe.test.mjs).
export const RAD = Math.PI / 180;

/**
 * Punto de la esfera visto en pantalla → [longitud, latitud] en grados.
 * x e y van de -1 a 1 desde el centro del globo (y hacia arriba); rot es proj.rotate() de d3.
 * Es la misma cuenta que hace el shader por cada píxel (ver FRAG), escrita en JS para probarla.
 */
export function viewToLonLat(x, y, rot) {
  const z = Math.sqrt(Math.max(0, 1 - x * x - y * y)),
    lam = Math.atan2(x, z),
    phi = Math.asin(Math.max(-1, Math.min(1, y)));
  // inversa de la rotación φ/γ de d3 (rotationPhiGamma.invert) y después la de λ
  const dp = (rot[1] || 0) * RAD,
    dg = (rot[2] || 0) * RAD,
    cp = Math.cos(phi),
    px = Math.cos(lam) * cp,
    py = Math.sin(lam) * cp,
    pz = Math.sin(phi),
    k = pz * Math.cos(dg) - py * Math.sin(dg);
  const lam1 = Math.atan2(py * Math.cos(dg) + pz * Math.sin(dg), px * Math.cos(dp) + k * Math.sin(dp)),
    phi1 = Math.asin(Math.max(-1, Math.min(1, k * Math.cos(dp) - px * Math.sin(dp))));
  let lon = (lam1 / RAD - (rot[0] || 0)) % 360;
  lon = ((lon + 540) % 360) - 180;
  return [lon, phi1 / RAD];
}

/** Dirección del sol vista desde la pantalla: x a la derecha, y arriba, z hacia quien mira. */
export function sunView(rotate, sunLonLat) {
  const [l, p] = rotate(sunLonLat).map((v) => v * RAD);
  return [Math.cos(p) * Math.sin(l), Math.sin(p), Math.cos(p) * Math.cos(l)];
}
