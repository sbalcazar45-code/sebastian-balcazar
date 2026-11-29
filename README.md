# GLOBMUSIC (beta)

Una biblioteca mundial de la música, ordenada en un globo por lugar, época y estilo. Cada canción suena dentro de la app con el reproductor oficial de YouTube.

## Qué hay en esta versión (beta 0.11)

- Globo con países, siglas y nombres, día y noche en tiempo real y fondo de estrellas.
- Biblioteca mundial armada desde Wikidata (CC0): canciones con su video oficial de YouTube, discos completos con su lista oficial y canales oficiales de artistas y bandas, ubicados en la ciudad de origen del artista.
- 75 canciones curadas a mano, que aparecen primero.
- Viaje por el mundo: una canción por país, conectada con la anterior por su estilo. El globo dibuja el recorrido y las conexiones de cada canción con otros países.
- Reproductor dentro de la app: botón de play en cada canción, «Escuchar todo» para la selección o el lugar elegido, anterior, siguiente y pausa. El globo viaja al lugar de cada canción.
- Si un video no permite reproducirse fuera de YouTube, la app avisa y pasa a la siguiente.
- Buscador que entiende frases como «rock de Concepción años 90» y explica cada estilo.
- Panel «Sonidos para crear» con enlaces a Freesound y otras bibliotecas: GLOBMUSIC no vende ni aloja sonidos.
- Versión beta, gratuita y sin cobros. Membresía de apoyo de US$5 al mes como lista de espera: no se cobra hasta terminar la beta. No incluye descargas ni quita anuncios de YouTube.

## Cumplimiento legal

- Páginas `terminos.html`, `privacidad.html` y `reclamos.html` (formulario de retiro de contenido que prepara un correo).
- Enlaces a los Términos de servicio de YouTube y a la Política de privacidad de Google en la app y en el reproductor.
- Reproductor en modo de privacidad mejorada (`youtube-nocookie.com`), sin tapar ni quitar anuncios.
- Botón «Reportar video» en el reproductor y «Reportar un problema» en cada ficha.
- `blocklist.json`: para retirar una ficha tras un reclamo, agrega su ID de YouTube (video, lista o canal) o su código de Wikidata (Q…) y publica. Desaparece del mapa para todos.
- Seis fichas curadas con videos subidos por fans ya no reproducen ese video: usan el canal oficial del artista si existe en Wikidata.
- Fuente Archivo, d3 y topojson alojados en `vendor/` (sin Google Fonts ni CDN), con sus licencias.

## Cómo está hecha

Sitio estático, sin paso de compilación:

- `index.html`: la app completa (HTML, CSS y JavaScript). Usa d3 y topojson-client desde `vendor/`.
- `countries-50m.json`: mapa detallado de países (world-atlas, Natural Earth, dominio público).
- `scripts/build-data.mjs`: arma `data/world.json` desde Wikidata en cada publicación de Vercel (unos 10 minutos). Si Wikidata no responde, la publicación falla y queda en línea la versión anterior.

Vercel publica solo con cada cambio en GitHub; la configuración está en `vercel.json`.

## Próximas etapas

1. Next.js + Supabase: cuentas, base de miembros y fichas aportadas por la comunidad.
2. Pago mensual con PayPal: plan de suscripción y aviso automático de pago.
3. Cambiar Vercel a un plan comercial antes de cobrar: el plan Hobby es para uso personal no comercial.
