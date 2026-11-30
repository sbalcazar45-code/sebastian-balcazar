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

## GLOBMUSIC Plus: cobro con Polar

Polar (polar.sh) es el vendedor autorizado (merchant of record): cobra, emite el comprobante y paga los impuestos de cada país. El cobro está **apagado** hasta que `GM_BILLING_ENABLED` sea `true`.

- `api/checkout.mjs`: crea el pago en Polar para la persona con sesión iniciada (Supabase).
- `api/polar-webhook.mjs`: recibe los avisos de Polar, verifica la firma, guarda cada aviso una sola vez en `billing_events` y actualiza `members`.
- `api/config.mjs`: dice a la app si el cobro está activo (sin claves secretas).
- `lib/billing.mjs`: verificación de firmas (Standard Webhooks) y estados de la suscripción.
- `supabase/schema.sql`: tablas `members`, `billing_events` y `saved_lists`, con seguridad por fila.

Variables de entorno en Vercel:

| Variable | Qué es |
|---|---|
| `GM_BILLING_ENABLED` | `true` para activar el cobro. Dejar vacío durante la beta. |
| `POLAR_SERVER` | `sandbox` para pruebas, `production` para cobrar de verdad. |
| `POLAR_ACCESS_TOKEN` | Token de organización de Polar (permiso `checkouts:write`). Secreto. |
| `POLAR_PRODUCT_ID` | ID del producto "GLOBMUSIC Plus" en Polar. |
| `POLAR_WEBHOOK_SECRET` | Secreto `whsec_` del webhook apuntado a `/api/polar-webhook`. Secreto. |
| `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` | Datos públicos del proyecto de Supabase (sirve también la antigua `SUPABASE_ANON_KEY`). |
| `SUPABASE_SECRET_KEY` | Clave secreta de Supabase (`sb_secret_...`, o la antigua `SUPABASE_SERVICE_ROLE_KEY`). Solo en Vercel. |
| `SITE_URL` | `https://globmusic.com` cuando el dominio esté conectado. |

## Antes del primer cobro real

1. Crear la SpA y hacer el inicio de actividades en el SII.
2. Crear la cuenta de Polar a nombre de la SpA y probar todo en `sandbox`.
3. Pasar Vercel al plan Pro: el plan Hobby es solo para uso no comercial.
4. Revisión de un contador: cómo se documentan en Chile los pagos que transfiere Polar.
5. Actualizar en los términos y la privacidad el nombre y RUT de la SpA como responsable.
