# GLOBMUSIC (beta)

Una biblioteca mundial de la música, ordenada en un globo por lugar, época y estilo. Cada canción suena dentro de la app con el reproductor oficial de YouTube.

## Qué hay en esta versión (beta 0.11)

- **Un género a la vez:** la app abre con una pantalla para elegir el género. El globo muestra toda la música de ese género, ubicada en la ciudad de origen del artista, y se afina por subgénero en dos niveles (por ejemplo Electrónica → Techno → Minimal techno). Las ramas salen de la jerarquía de Wikidata («subclase de»), que `scripts/build-data.mjs` guarda en `subRoot`; cuando un subgénero no la tiene, la rama se deduce de su nombre (`src/lib/subgenres.js`). La misma jerarquía clasifica géneros cuyo nombre no dice la familia («Música Oberkrainer» → folclor). Las etiquetas de Wikidata que no son géneros musicales (cine, comedia, televisión, literatura…) nunca se muestran como subgénero (`isNotMusic` en `src/lib/subgenres.js`). El género y el subgénero quedan en la URL (`?g=electronica&s=Techno`) para compartirlos.
- **Ficha completa de cada canción, disco o artista:** fecha exacta de lanzamiento, duración, disco, intérpretes, composición, letra, producción, sello, idioma, géneros, integrantes y lista de canciones, más el resumen de Wikipedia y enlaces a Wikipedia, MusicBrainz, Spotify y el sitio oficial. La trae `api/ficha.mjs` desde Wikidata y Wikipedia al abrir la ficha, y la caché de Cloudflare la guarda una semana (Wikidata recibe una consulta por ficha, no una por visita). El texto de Wikipedia se muestra con su licencia CC BY-SA 4.0. Si no existe en español, se muestra en inglés con un aviso. Las 75 fichas curadas tienen su código de Wikidata en `src/data/curated.js` (`wd`): de la canción, del disco que la contiene o, si no hubo coincidencia segura, del artista (`wdk`).
- Cuando Wikidata solo sabe el país del artista, la ficha se ubica en el centro del país y su pin se dibuja con borde punteado («ubicación aproximada»).
- Globo con países, siglas y nombres, día y noche en tiempo real y fondo de estrellas.
- **Membresía de artistas:** perfil propio en el globo, sección de nuevos artistas, página con todas sus plataformas, lanzamientos y eventos con venta de entradas en Novedades (ver «Membresía de artistas»).
- **Mapa de calles:** al acercarse más allá del zoom máximo del globo (o con el botón de calles, o «Ver calles» de un lugar) la vista pasa a un mapa real con calles, nombres y edificios en 3D (`src/globe/street.js`, con [MapLibre](https://maplibre.org) y las teselas libres de [OpenFreeMap](https://openfreemap.org), datos de OpenStreetMap). La librería se descarga recién al entrar, y al alejarse se vuelve al globo. Cada lugar y el centro del mapa traen enlaces a Google Maps y Street View (`src/lib/maps.js`, URL públicas de Google Maps, sin clave), igual que los eventos del panel Novedades. Solo se muestran ciudades y recintos públicos, nunca domicilios: la API de Street View dentro de la página exige una clave de pago de Google y por eso se abre en Google Maps.
- Biblioteca mundial armada desde Wikidata, MusicBrainz y Discogs (las tres CC0): unas 180 mil canciones con su video oficial de YouTube, discos completos con su lista oficial y canales oficiales de artistas y bandas, ubicados en la ciudad de origen del artista. MusicBrainz suma unas 95 mil canciones que Wikidata no tiene; el género de cada una sale del artista en Wikidata y, si Wikidata no lo sabe, de Discogs (CC0): los estilos más frecuentes en los discos del artista, unidos por el enlace a Discogs que trae MusicBrainz y traducidos al género de Wikidata con el mismo nombre en inglés. Si el artista no tiene género en ninguna de las dos, se usa el de los discos de la canción que MusicBrainz enlaza a Wikidata o a Discogs, y si no, el de los discos de sus otras canciones. Las que siguen sin género entran igual, en «Otros estilos» con el subgénero «Sin clasificar», ubicadas por su artista y buscables por artista o título (los géneros de MusicBrainz tienen licencia no comercial y no se usan). Sus fichas dicen «Dato de MusicBrainz» y no tienen la ficha completa de Wikidata.
- 75 canciones curadas a mano, que aparecen primero.
- **Un género y un lustro a la vez:** el mapa nunca pinta todo el catálogo junto. Siempre muestra un género y un bloque de 5 años (1990–1994, 1995–1999…), más un bloque «Sin fecha» para los temas sin año. Los bloques se calculan con los datos del género, del año más antiguo al más nuevo (`src/lib/lustros.js`), y el control de «Época» los recorre con anterior/siguiente, un rango por pasos con barras de cuántos temas hay en cada lustro y «Recorrer lustros». Al empezar se elige el lustro con más temas del género; al cambiar de género se queda el más cercano con temas; una búsqueda con época («años 90») o una ficha de otro lustro llevan a su lustro. El lustro queda en la URL (`?l=1995`, `?l=sf`).
- Viaje por el mundo: una canción por país, conectada con la anterior por su estilo. El globo dibuja el recorrido y las conexiones de cada canción con otros países.
- Reproductor dentro de la app: botón de play en cada canción, «Escuchar todo» para la selección o el lugar elegido, anterior, siguiente y pausa. El globo viaja al lugar de cada canción.
- Si un video no permite reproducirse fuera de YouTube, la app avisa y pasa a la siguiente.
- Buscador que entiende frases como «rock de Concepción años 90» y explica cada estilo.
- **Búsqueda en YouTube Music** para lo que no está en la biblioteca: la opción «Buscar en YouTube» del buscador (o el enlace cuando no reconoce lo escrito) llama a `/api/musica` (youtubeMusicService, más abajo), que consulta la API de datos de YouTube desde el servidor y devuelve canciones que se pueden escuchar dentro de la app, primero las del artista o su sello (canales «Artista - Topic», VEVO o «Provided to YouTube by…»). Suenan en el reproductor de la app pero no tienen lugar ni estilo, así que no aparecen en el globo. Cada resultado muestra artista, disco, año, carátula y un botón «30 s» para escuchar un tramo cerca del coro. Las carátulas se cargan recién con el permiso para YouTube (antes, un recuadro vacío y el enlace «Mostrar carátulas»): cargarlas conecta con Google. Cada búsqueda gasta 101 de las 10.000 unidades diarias gratis (unas 99 búsquedas al día); la caché de Cloudflare guarda cada respuesta un día, con la búsqueda normalizada («Bad Bunny» y «bad bunny» cuentan una vez). Para que nadie agote ese cupo, cada búsqueda nueva pasa por un contador (`lib/quota.mjs`, en un Durable Object de Cloudflare, `worker/quota.mjs`): hasta 20 búsquedas nuevas por hora y conexión (`YT_SEARCHES_PER_IP`) y hasta 9.000 unidades al día en total (`YT_DAILY_BUDGET`, el día de YouTube termina a medianoche de California). Lo que ya está en la caché no cuenta. Pasado el límite responde 429 (por conexión) o 503 (del día) con `Retry-After`, y el navegador no vuelve a pedir hasta ese plazo. La IP solo se usa en memoria, como un hash con sal aleatoria; no se guarda. Si YouTube no responde (límite, cupo agotado, caída o sin conexión) o no encuentra nada, el buscador muestra lo más parecido de la biblioteca del mapa (`src/lib/fallback.js`: el texto completo y cada palabra con significado, por ejemplo «prisioneros» en «prisioneros karaoke») y ofrece abrir la búsqueda en YouTube. Necesita el secreto `YOUTUBE_API_KEY`: una clave de la API YouTube Data API v3 creada en Google Cloud Console, restringida a esa API, cargada con `npx wrangler secret put YOUTUBE_API_KEY`. Sin la clave, la opción responde que no está activa. Para más cupo, Google pide una revisión de cumplimiento (gratis).
- **youtubeMusicService** (`lib/youtube-music.mjs` en el servidor, `GET /api/musica?q=&artist=&genre=&n=`, y `src/lib/youtubeMusicService.js` en el navegador): busca canciones del catálogo de YouTube Music por nombre, artista o género y devuelve título, artista, disco, año, carátula, duración y el ID del video, que suena con el reproductor de YouTube de la app. Usa la API oficial de datos de YouTube (search.list con la categoría Música y, si el género tiene tema propio en YouTube, su `topicId`; si no, el género va como texto) más videos.list para los detalles: los videos que entregan los sellos («Provided to YouTube by…») traen canción, artistas, disco y año de lanzamiento; en los demás el año es el de subida y se marca como aproximado. No usa librerías no oficiales de YouTube Music: imitan la API interna de music.youtube.com, que los términos de YouTube no permiten y que cambia sin aviso. Gasta 101 unidades por búsqueda (unas 99 al día con el cupo gratis) y la caché de Cloudflare guarda cada respuesta un día. `previewWindow(duración)` da un tramo de 30 s para previsualizar con `loadVideoById({ videoId, startSeconds, endSeconds })`. Las carátulas son de i.ytimg.com (Google): mostrarlas solo después del permiso para YouTube. El buscador de la app lo usa para lo que no está en el mapa; `/api/buscar` está retirada: responde 410 para que las pestañas abiertas con la versión anterior se recarguen. Las variables están en `.env.example`.
- Panel «Sonidos para crear» con enlaces a Freesound y otras bibliotecas: GLOBMUSIC no vende ni aloja sonidos.
- Versión beta, gratuita y sin cobros. Membresía de apoyo de US$5 al mes como lista de espera: no se cobra hasta terminar la beta. No incluye descargas ni quita anuncios de YouTube.

## Cumplimiento legal

- Páginas `terminos.html`, `privacidad.html` y `reclamos.html` (formulario de retiro de contenido que prepara un correo).
- Enlaces a los Términos de servicio de YouTube y a la Política de privacidad de Google en la app y en el reproductor.
- Reproductor en modo de privacidad mejorada (`youtube-nocookie.com`), sin tapar ni quitar anuncios.
- **Permiso antes de YouTube:** antes del primer play, la app pide permiso para cargar el reproductor (en la UE, un reproductor de terceros que guarda datos en el dispositivo requiere consentimiento previo). Sin permiso no se conecta con Google. La decisión queda en el navegador (`gm-yt-ok`) y se retira desde la política de privacidad.
- **Unión Europea:** la política de privacidad tiene una sección para la UE y el EEE (bases legales del RGPD, transferencias, derechos y autoridad de control) y los términos dan 14 días de retracto con devolución completa a todos. Antes de cobrar a usuarios de la UE hace falta, además: un representante en la UE (art. 27 RGPD), los acuerdos de tratamiento de datos (los de Cloudflare y Supabase rigen por sus términos, también en el plan gratis), y el precio con impuestos incluidos en Polar (modo «Location-based»).
- Botón «Reportar video» en el reproductor y «Reportar un problema» en cada ficha.
- `public/blocklist.json`: para retirar una ficha tras un reclamo, agrega su ID de YouTube (video, lista o canal) o su código de Wikidata (Q…) y publica (en un minuto queda en línea). Desaparece del mapa y del archivo público de datos.
- Seis fichas curadas con videos subidos por fans ya no reproducen ese video: usan el canal oficial del artista si existe en Wikidata.
- Fuentes Space Grotesk y JetBrains Mono alojadas en el sitio con Fontsource (sin Google Fonts) y licencias de d3 y topojson en `vendor/` (sin CDN).

## Cómo está hecha

Sitio estático empaquetado con Vite. Solo se publica la carpeta `dist/`: el código del servidor, los scripts y el esquema SQL no quedan accesibles por URL.

```
index.html, terminos.html, privacidad.html, reclamos.html   páginas (solo HTML)
src/
  main.js          la app: globo, filtros, lista, ficha, reproductor y búsqueda
  styles.css       estilos de la app
  data/            datos fijos: fichas curadas, lugares, géneros, etiquetas, sonidos, mapa liviano
  lib/             utilidades sin estado (util.js, sun.js) y código que comparten la app y los scripts:
                   format.js (columnas y versión de la biblioteca), subgenres.js (ramas de subgéneros)
  legal/           scripts de las páginas legales
public/            se copia tal cual: mapa detallado, blocklist, fuente y licencias
  data/            biblioteca mundial (generada, no va al repositorio):
                   index.json, g/<n>.json y artists.json para la app (la completa, world-v2.json,
                   está en el release "data": pasa los 25 MiB por archivo de Cloudflare)
api/, lib/         funciones del servidor: ficha completa, lista de espera y cobro (ver más abajo)
worker/            punto de entrada en Cloudflare Workers: dirige /api/* a las funciones de api/
scripts/           build-data.mjs arma la biblioteca desde Wikidata y MusicBrainz; fetch-data.mjs la descarga ya armada
                   mb-fetch.sh y mb-extract.mjs sacan del volcado de MusicBrainz lo que usa build-data.mjs;
                   dg-fetch.sh y dg-extract.mjs, los géneros de esos artistas y discos del volcado de Discogs
tests/             pruebas (node --test)
```

- d3 y topojson-client vienen de npm con la versión fija y quedan dentro del paquete (sin CDN).
- `public/countries-50m.json`: mapa detallado de países (world-atlas, Natural Earth, dominio público).
- `src/globe/`: la Tierra del globo, dibujada con WebGL (`earth.js`) bajo el mapa de d3, con la misma proyección y rotación (`math.js`, probada contra d3 en `tests/globe.test.mjs`). Imágenes de NASA Earth Observatory (Blue Marble Next Generation y Black Marble 2016, dominio público; ver `src/globe/textures/CREDITS.txt`): de día, de noche (luces de las ciudades) y una máscara del mar para el reflejo del sol. Unos 440 KB al abrir; la de 4096 píxeles (850 KB) solo se descarga al acercarse. Sin WebGL queda el globo dibujado de antes.
- **Descarga por género:** al abrir, la app descarga solo `data/index.json` (unos 2 KB comprimido: países y cuántos temas tiene cada género). Cada género se descarga al elegirlo, en partes de hasta 15 mil fichas (unos 440 KB comprimidos): primero `data/g/<n>.json`, con las fichas de Wikidata, y después `data/g/<n>-1.json`, `<n>-2.json`…, de a una, que se suman al globo a medida que llegan (Rock y Pop tienen cuatro partes, Tango una de 1 KB). El buscador descarga `data/artists.json` la primera vez que se escribe en él, para encontrar artistas de otros géneros y cambiar a ese género: unos 150 mil nombres agrupados por género principal y géneros, en orden alfabético dentro de cada grupo (2 MB, unos 940 KB comprimido; con una fila por artista eran 3,6 MB y 1,2 MB). Antes se descargaban 2,4 MB en cada visita. Los archivos los escribe `scripts/lib/write-data.mjs` a partir de la biblioteca ya validada y sin las fichas del blocklist. Sus columnas y su versión están en un solo lugar, `src/lib/format.js`: lo usan los scripts que escriben los archivos y la app que los lee, y la app rechaza un archivo de una versión que no conoce. Si cambia el orden o el significado de una columna, hay que subir `FORMAT_VERSION`.
- **Biblioteca mundial:** la arma una vez por semana la acción `.github/workflows/data.yml` (lunes a las 03:17 de Chile, unos 25 minutos) y la sube al release `data` del repositorio como `world-v<versión>.json` (la versión de `FORMAT_VERSION`: así un sitio publicado antes de un cambio de formato sigue leyendo el archivo que entiende). Baja el volcado completo de MusicBrainz (unos 7 GB, `scripts/mb-fetch.sh`), comprueba su suma SHA-256 y saca solo las tablas que hacen falta sin guardarlo. Después baja el volcado mensual de discos de Discogs (unos 640 MB, `scripts/dg-fetch.sh`), también con su suma SHA-256, y guarda los estilos de los artistas de MusicBrainz. Discogs bloquea las descargas desde GitHub Actions, así que en la práctica usa la copia que se sube a mano cada mes al release `data` (ver «Géneros de Discogs» abajo); si no hay copia, la biblioteca se arma igual sin esos géneros. Cada publicación solo la descarga con `scripts/fetch-data.mjs`, en segundos. Si la descarga falla, la arma desde Wikidata como respaldo (sin MusicBrainz). Si tampoco funciona, la publicación falla y queda en línea la versión anterior.
- Antes de publicarla se valida (mínimos de canciones, discos, canales, países y lugares, y que cada ficha apunte a un artista y lugar existentes) y se le quitan las fichas de `public/blocklist.json`. Una ficha retirada desaparece también del archivo público, no solo del mapa.
- Para actualizarla antes del lunes: pestaña **Actions → Biblioteca mundial → Run workflow** (o `gh workflow run data.yml`). Cuando termine, la acción «Publicar en Cloudflare» publica el sitio con ella.
- **Géneros de Discogs (a mano, una vez al mes):** Discogs está detrás de Cloudflare y rechaza con 403 las descargas desde los servidores de GitHub, pero no desde un computador normal. Por eso el volcado se sube a mano al release `data` y `scripts/dg-fetch.sh` lo toma de ahí cuando la descarga directa falla. Discogs publica uno nuevo a principios de cada mes:
  1. Abrir **https://data.discogs.com/** en el navegador, entrar a la carpeta del año y bajar `discogs_AAAAMMDD_masters.xml.gz` (unos 640 MB) y `discogs_AAAAMMDD_CHECKSUM.txt` del mes más reciente. No descomprimirlo ni cambiarle el nombre.
  2. En GitHub: **Releases → «Biblioteca mundial (datos)» → ✏️ Edit**, arrastrar los dos archivos al recuadro de adjuntos, esperar a que terminen de subir y presionar **Update release**. Se puede borrar el par del mes anterior (la ✕ junto a cada archivo) para no acumular.
  3. Opcional: **Actions → Biblioteca mundial → Run workflow** para usarlo antes del lunes. En el registro del paso `dg-fetch.sh` debe decir «copia del release "data"» y «Suma SHA-256 correcta».

  Se usa siempre el más reciente que haya en el release; si tiene más de 45 días, la acción avisa con una advertencia. Sin el CHECKSUM solo se comprueba que el `.gz` esté completo.
- Las fichas curadas están en `src/data/curated.js`, cada una con su id fijo (`f0`…`f74`): no hay que cambiarlo ni reutilizarlo.

**Alojamiento: Cloudflare Workers** (plan gratis, que permite uso comercial e incluye el acuerdo de tratamiento de datos).
- Los archivos de `dist/` los sirve Cloudflare directamente; solo `/api/*` pasa por `worker/index.mjs` (configuración en `wrangler.jsonc`). Las cabeceras de seguridad y caché están en `public/_headers`.
- La acción `.github/workflows/deploy.yml` publica con cada cambio en `main` (después de lint y pruebas) y cuando termina la biblioteca semanal. Necesita los secretos `CLOUDFLARE_API_TOKEN` y `CLOUDFLARE_ACCOUNT_ID` en GitHub.
- Probar en local con el motor de Cloudflare: `npm run cf:dev` (secretos de prueba en `.dev.vars`, que no va al repositorio).

## Membresía de artistas

Artistas y bandas crean su perfil en `artistas.html`: entran con un enlace al correo (Supabase Auth, sin contraseña; la sesión se guarda como indica «Sesión del panel» más abajo), cargan nombre, ciudad, país, género, biografía, hasta 10 canciones con su video de YouTube, sus enlaces a Spotify, Apple Music, Deezer, TIDAL, Bandcamp, etc., hasta 5 lanzamientos y hasta 8 eventos (recinto público, fecha, hora, precio y enlace a su ticketera). Lo envían a revisión y, al aprobarse, aparece:

- en el globo, en su ciudad, con pin destacado («★», aro con el acento) y sus canciones como fichas que suenan con el reproductor de YouTube;
- en Novedades → «Nuevos artistas» (por país y género) y sus lanzamientos en la lista de la semana;
- en su página pública `artista.html?a=<dirección>`, con botones a todas sus plataformas, y con el enlace directo al globo `/?artista=<dirección>`.
- sus eventos, en Novedades → Eventos, en su página y en su ficha del globo, con «Comprar entradas» (enlace a la ticketera: GLOBMUSIC no vende entradas) y «Cómo llegar» (Google Maps).

No se suben archivos ni se venden reproducciones: GLOBMUSIC da visibilidad y lleva a la gente a escuchar al artista en sus plataformas. La distribución a Spotify, Apple Music y otras exige un contrato con una distribuidora (agregadora) y queda para una etapa siguiente.

Cómo está hecha:

- `src/lib/artists.js`: reglas del perfil (las usan el panel, la API y el globo), plataformas y dominios aceptados.
- `api/login.mjs`, `api/refresh.mjs`: enlace de acceso al correo y renovación de la sesión.
- `api/artista.mjs`: el perfil propio (GET), guardar el borrador (PUT) y enviarlo a revisión (POST). Con el cobro activo, enviar exige la membresía al día.
- `api/artistas-admin.mjs`: revisión para los correos de `GM_ADMIN_EMAILS` (aparece en el mismo `artistas.html`). Aprobar exige la ubicación de la ciudad (botón «Buscar ciudad», con OpenStreetMap; se guarda con dos decimales).
- `api/artistas.mjs`: la lista pública (solo perfiles aprobados y, con cobro, con membresía al día), en caché 5 minutos.
- `supabase/schema.sql`: tablas `artist_profiles` (el artista edita `draft`; al aprobar se copia a `data`, lo único que se publica) y `artist_subs` (membresía en Polar).

Para activarla:

1. Ejecutar de nuevo `supabase/schema.sql` en el editor SQL de Supabase (agrega las tablas nuevas).
2. En Supabase → Authentication → URL Configuration, agregar `SITE_URL/artistas.html` a las direcciones de regreso permitidas (Redirect URLs).
3. Secretos del Worker: `GM_ADMIN_EMAILS` (correos de quienes revisan, separados por coma) y, para cobrar, `POLAR_ARTIST_PRODUCT_ID` (producto «Membresía de artista» en Polar). El webhook de Polar es el mismo: separa las suscripciones por producto.
4. Mientras `GM_BILLING_ENABLED` no sea `true`, la membresía de artista es gratis (beta) y cualquier artista puede enviar su perfil.
5. Correos: el correo de Supabase de serie manda muy pocos por hora y suele caer en spam. Para la beta abierta conviene un SMTP propio (Supabase → Authentication → Emails → SMTP Settings), por ejemplo con Resend o Brevo.
6. Comprobar: `SITE_URL/api/estado` (lo sirve el Worker de Cloudflare desde `lib/estado.mjs`; no existe en la vista previa de Vercel, que admite 12 funciones) responde sí o no a cada paso (Supabase configurado, tablas creadas, revisores, clave de YouTube, cobro) y `listo: true` cuando el panel puede funcionar. Nunca muestra claves, correos ni cantidades. La Redirect URL y el SMTP no se pueden ver desde el servidor: se prueban entrando a `artistas.html` con un correo.


### Sesión del panel

El token de renovación de Supabase, el que dura, nunca queda al alcance de JavaScript. Al volver del correo, `src/artists/session.js` lo entrega a `POST /api/refresh` (`api/refresh.mjs`), que lo rota y lo guarda en la cookie `gm_rt`: `HttpOnly; Secure; SameSite=Strict; Path=/api/refresh`, 30 días. La página guarda solo el token de acceso, en memoria (dura una hora); al recargar pide otro con la cookie. En el almacenamiento local queda solo la marca `gm-artist-in`, sin tokens. `/api/refresh` rechaza los pedidos con un `Origin` de otro sitio. Salir (`DELETE /api/refresh`) revoca la sesión en Supabase y borra la cookie. Las sesiones guardadas por la versión anterior (`gm-artist-session` con los tokens) se pasan a la cookie la primera vez y se borran.

### Sin conexión

`public/sw.js` es un service worker sin dependencias que registra `src/app/offline.js`. Guarda las páginas y sus archivos (`/assets/*`, que llevan hash y se sirven desde la copia), `data/index.json`, `data/artists.json` y las partes del último género abierto (al abrir otro, se borran las del anterior). Las páginas y los datos se piden primero a la red y, sin conexión, salen de la copia. No toca `/api/*`, YouTube ni las teselas del mapa. En la primera visita la página le manda lo que ya cargó para que lo guarde igual. Sin conexión, la app lo avisa arriba del globo y, al tocar play, dice que para escuchar hace falta internet. Para forzar una copia nueva de todo, sube `VERSION` en `public/sw.js`; `/sw.js` se sirve con `Cache-Control: no-cache` (`public/_headers`). La prueba e2e «sin conexión» abre la app, la recarga sin red y prueba el aviso.
## Novedades semanales

El panel «Novedades» muestra `public/novedades.json`: lanzamientos, noticias y eventos de música de todo el mundo. Lo renueva cada viernes una tarea programada de Claude que sigue la skill `.claude/skills/novedades/SKILL.md`: busca en la web, escribe resúmenes propios con el enlace a cada fuente y abre un pull request que se revisa antes del merge. `tests/news.test.mjs` valida el archivo en cada pull request (tipos, fechas, enlaces https, largos y sin HTML), así un archivo mal formado no llega al sitio. Para actualizarlas a mano, pide «actualiza las novedades» en Claude Code dentro del repositorio.

## Desarrollo

Requiere Node.js 26.

```
npm ci                 instala las dependencias exactas de package-lock.json
npm run dev            servidor local en http://localhost:5173
npm run fetch:data     descarga la biblioteca mundial ya armada (segundos, opcional)
npm run build:data     la arma desde Wikidata (unos 25 minutos; normalmente no hace falta). Suma MusicBrainz si
                       existe data-src/mb.json: bash scripts/mb-fetch.sh (baja 7 GB) o MB_FILE=<archivo>, y los
                       géneros de Discogs si existe data-src/dg.json: bash scripts/dg-fetch.sh (baja 640 MB) o DG_FILE=<archivo>
npm run lint           revisa el código
npm test               corre las pruebas
npm run e2e            pruebas de navegador (Playwright) sobre dist/: antes, npm run build:prod
npm run build          arma dist/
```

Sin `public/data/` la app funciona igual, con las 75 canciones curadas. Para tener la biblioteca en local, `npm run fetch:data`. `npm run dev` también sirve las funciones de `api/` (adaptador de desarrollo en `vite.config.js`): la ficha completa funciona en local; el cobro y la lista de espera responden que no están disponibles si no hay variables de entorno.

## Seguridad

El repositorio es público. Por eso:

- Ninguna clave va al repositorio: están como secretos del Worker en Cloudflare (`npx wrangler secret put NOMBRE`). `.gitignore` excluye `.env*`, `.dev.vars*`, `.wrangler/` y `.vercel/` (este último por si alguien vincula Vercel en local).
- La CI (`.github/workflows/ci.yml`) corre lint, pruebas, build, `npm audit` y Gitleaks (búsqueda de secretos) en cada cambio, con permisos de solo lectura y acciones fijadas por commit.
- Dependabot avisa las actualizaciones de npm y de las acciones.
- `.npmrc` impide que las dependencias ejecuten scripts al instalarse y fija las versiones exactas.
- `public/_headers` envía una política de seguridad de contenido (CSP) estricta y cabeceras de seguridad (las respuestas de `/api/*` llevan las suyas desde `worker/index.mjs`). Si agregas un servicio externo (por ejemplo Supabase en el navegador), súmalo a la CSP o el navegador lo bloqueará.

## GLOBMUSIC Plus: cobro con Polar

Polar (polar.sh) es el vendedor autorizado (merchant of record): cobra, emite el comprobante y paga los impuestos de cada país. El cobro está **apagado** hasta que `GM_BILLING_ENABLED` sea `true`.

- `api/checkout.mjs`: crea el pago en Polar para la persona con sesión iniciada (Supabase).
- `api/polar-webhook.mjs`: recibe los avisos de Polar, verifica la firma, guarda cada aviso una sola vez en `billing_events` y actualiza `members`.
- `api/waitlist.mjs`: guarda la lista de espera de Plus en la tabla `waitlist` (funciona con el cobro apagado). Tiene un campo trampa y un tiempo mínimo de llenado contra bots; para más protección, agrega una regla de límite de peticiones a `/api/waitlist` en las reglas de seguridad (WAF) de Cloudflare.
- `api/config.mjs`: dice a la app si el cobro está activo (sin claves secretas).
- `lib/billing.mjs`: verificación de firmas (Standard Webhooks) y estados de la suscripción.
- `supabase/schema.sql`: tablas `members`, `billing_events`, `saved_lists` y `waitlist`, con seguridad por fila.

Secretos del Worker en Cloudflare (`npx wrangler secret put NOMBRE`):

| Variable | Qué es |
|---|---|
| `GM_BILLING_ENABLED` | `true` para activar el cobro. Dejar vacío durante la beta. |
| `POLAR_SERVER` | `sandbox` para pruebas, `production` para cobrar de verdad. |
| `POLAR_ACCESS_TOKEN` | Token de organización de Polar (permiso `checkouts:write`). Secreto. |
| `POLAR_PRODUCT_ID` | ID del producto "GLOBMUSIC Plus" en Polar. |
| `POLAR_WEBHOOK_SECRET` | Secreto `whsec_` del webhook apuntado a `/api/polar-webhook`. Secreto. |
| `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` | Datos públicos del proyecto de Supabase (sirve también la antigua `SUPABASE_ANON_KEY`). |
| `SUPABASE_SECRET_KEY` | Clave secreta de Supabase (`sb_secret_...`, o la antigua `SUPABASE_SERVICE_ROLE_KEY`). Solo como secreto del Worker. |
| `SITE_URL` | Dirección oficial del sitio. Variable pública en `wrangler.jsonc` (hoy `https://globmusic.sbalcazar45.workers.dev`); cambiarla por el dominio propio cuando esté conectado. |

## Antes del primer cobro real

1. Crear la SpA y hacer el inicio de actividades en el SII.
2. Crear la cuenta de Polar a nombre de la SpA y probar todo en `sandbox`.
3. Alojamiento: Cloudflare Workers en plan gratis permite cobrar (el plan Hobby de Vercel no). No pedir datos de tarjeta en el sitio: el pago se hace en la página de Polar.
4. Revisión de un contador: cómo se documentan en Chile los pagos que transfiere Polar.
5. Actualizar en los términos y la privacidad el nombre y RUT de la SpA como responsable.
