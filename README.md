# GLOBOMUSIC

Una biblioteca mundial de la música, ordenada en un globo por lugar, época y estilo. Cada canción suena dentro de la app con el reproductor oficial de YouTube.

## Qué hay en esta versión (web 0.9)

- Globo con países, siglas y nombres, día y noche en tiempo real y fondo de estrellas.
- Biblioteca mundial armada desde Wikidata (CC0): canciones con su video oficial de YouTube, discos completos con su lista oficial y canales oficiales de artistas y bandas, ubicados en la ciudad de origen del artista.
- 75 canciones curadas a mano, que aparecen primero.
- Viaje por el mundo: una canción por país, conectada con la anterior por su estilo. El globo dibuja el recorrido y las conexiones de cada canción con otros países.
- Reproductor dentro de la app: botón de play en cada canción, «Escuchar todo» para la selección o el lugar elegido, anterior, siguiente y pausa. El globo viaja al lugar de cada canción.
- Si un video no permite reproducirse fuera de YouTube, la app avisa y pasa a la siguiente.
- Buscador que entiende frases como «rock de Concepción años 90» y explica cada estilo.
- Panel «Escuchar y descargar» con enlaces a Freesound y YouTube.
- Membresía de US$5 al mes (pago con PayPal todavía no conectado).

## Cómo está hecha

Sitio estático, sin paso de compilación:

- `index.html`: la app completa (HTML, CSS y JavaScript). Usa d3 y topojson-client desde jsDelivr.
- `countries-50m.json`: mapa detallado de países (world-atlas, Natural Earth, dominio público).
- `scripts/build-data.mjs`: arma `data/world.json` desde Wikidata en cada publicación de Vercel (unos 10 minutos). Si Wikidata no responde, la publicación falla y queda en línea la versión anterior.

Vercel publica solo con cada cambio en GitHub; la configuración está en `vercel.json`.

## Próximas etapas

1. Next.js + Supabase: cuentas, base de miembros y fichas aportadas por la comunidad.
2. Pago mensual con PayPal: plan de suscripción y aviso automático de pago.
3. Cambiar Vercel a un plan comercial antes de cobrar: el plan Hobby es para uso personal no comercial.
