// Ruta retirada: el buscador usa /api/musica desde que se sumó YouTube Music. Solo responde a las
// pestañas que quedaron abiertas con la versión anterior de la app, para que la recarguen.
export const GET = () =>
  Response.json(
    { error: "El buscador se actualizó: recarga la página para seguir buscando." },
    { status: 410, headers: { "cache-control": "no-store" } },
  );
