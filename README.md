# GLOBOMUSIC

Qué sonaba en este lugar, en esta época. Un globo para descubrir música por estilo, lugar y época, al estilo de Radio Garden pero con la música de cada lugar.

## Qué hay en esta versión (web 0.7)

- Globo con países, siglas y nombres, día y noche en tiempo real y fondo de estrellas.
- 75 fichas de ejemplo en 39 lugares, 11 géneros y 50 subgéneros.
- Radio por lugar: lo que queda dentro de la mira se sintoniza.
- Reproductor de YouTube dentro de la app para las fichas que tienen un enlace oficial de YouTube.
- Buscador que entiende frases como «rock de Concepción años 90» y explica cada estilo.
- Panel «Escuchar y descargar» con enlaces a Freesound y YouTube.
- Membresía de US$5 al mes (pago con PayPal todavía no conectado).

## Cómo está hecha

Sitio estático, sin paso de compilación:

- `index.html`: la app completa (HTML, CSS y JavaScript). Usa d3 y topojson-client desde jsDelivr.
- `countries-50m.json`: mapa detallado de países (world-atlas, Natural Earth, dominio público).

Para publicar en Vercel: importar el repositorio con «Framework Preset: Other», sin comando de compilación.

## Próximas etapas

1. Enlaces oficiales verificados de YouTube para cada ficha, para que la radio suene sola.
2. Next.js + Supabase: cuentas, base de miembros y fichas aportadas por la comunidad.
3. Pago mensual con PayPal: plan de suscripción y aviso automático de pago.
4. Cambiar Vercel a un plan comercial antes de cobrar: el plan Hobby es para uso personal no comercial.
