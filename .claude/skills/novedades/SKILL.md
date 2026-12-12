---
name: novedades
description: Actualiza las novedades de música de GLOBMUSIC (public/novedades.json) con lanzamientos, noticias y eventos de la semana en todo el mundo, y propone el cambio en un pull request. Úsala en la tarea semanal o cuando pidan actualizar las novedades.
---

# Novedades semanales de GLOBMUSIC

GLOBMUSIC muestra en el panel «Novedades» (`src/ui/news.js`) lo que hay en `public/novedades.json`.
Tu trabajo: renovar ese archivo con lo más importante de la última semana en la música **de todo el
mundo, sin región preferida**, y proponerlo en un pull request para que el dueño lo revise.

## 1. Preparar

- Trabaja en una rama nueva desde `main` actualizado: `novedades/AAAA-MM-DD` (la fecha de hoy).
- Lee `public/novedades.json` y `src/lib/news.js` (el formato y sus límites).

## 2. Buscar

Usa la búsqueda web (WebSearch; WebFetch o el agente `web-fetch` para leer una página). Busca lo de
los **últimos 7 días**, más los eventos de las **próximas 8 semanas**:

- **Lanzamientos**: discos y canciones importantes estrenados en la semana (el viernes es el día
  habitual). Equilibra continentes y estilos: América, Europa, África, Asia, Oceanía; pop, rock, urbano,
  electrónica, folclor y músicas tradicionales, jazz, clásica…
- **Noticias**: anuncios de giras, premios, muertes de artistas, hitos de la industria. Nada de
  rumores, chismes ni vida privada.
- **Eventos**: festivales y conciertos grandes con fecha y ciudad confirmadas.

Prefiere fuentes primarias o de prensa reconocida (sitio del artista o sello, medios musicales y
diarios conocidos). Confirma cada dato en al menos una fuente fiable; si dos fuentes se contradicen o
no puedes confirmar la fecha, déjalo fuera.

## 3. Escribir

Cada novedad es un objeto con estos campos (los opcionales se omiten si no aplican):

| campo | qué va |
| --- | --- |
| `tipo` | `"lanzamiento"`, `"noticia"` o `"evento"` |
| `titulo` | titular propio, máximo 120 caracteres |
| `texto` | resumen propio de 1 a 3 frases, máximo 420 caracteres |
| `fecha` | `AAAA-MM-DD`: el día del lanzamiento, de la noticia o del inicio del evento |
| `hasta` | opcional, solo eventos de varios días: el último día |
| `artista` | opcional: el nombre tal como se escribe (sirve para buscarlo en el mapa) |
| `lugar` | opcional: en un evento, «Sala o recinto, Ciudad, País» (abre en Google Maps desde el panel; solo lugares públicos, nunca un domicilio); en lo demás, «Ciudad, País» o el país del artista |
| `fuente` | nombre del medio o sitio, máximo 60 caracteres |
| `url` | enlace `https` a la nota o página de la fuente |

Reglas:

- **En español**, con tus propias palabras. Nunca copies frases ni párrafos de la fuente; nada de citas
  largas. El texto resume el hecho; el detalle queda en la fuente enlazada.
- Sin `<` ni `>`, sin HTML ni Markdown, sin emojis.
- Hechos, no opiniones ni publicidad. Sin datos personales de nadie fuera de su vida pública.
- Entre **12 y 30 novedades** en total, con los tres tipos representados y variedad de países.
- Conserva las novedades de la semana anterior que sigan vigentes (eventos que no han pasado) si caben;
  quita lanzamientos y noticias de más de 30 días y eventos ya terminados. Máximo 40 en total.
- Pon `actualizado` en la fecha de hoy y deja `v` en 1.

## 4. Revisar

- `npm ci` si hace falta, luego `npm test` (incluye la validación del archivo, `tests/news.test.mjs`) y
  `npm run lint`. Si algo falla, corrígelo; no cambies las pruebas ni `src/lib/news.js` para que pase.
- Relee cada novedad contra su fuente: fecha, nombres y lugar.

## 5. Proponer

- Un solo commit que cambie solo `public/novedades.json`, con un mensaje como
  «Novedades del AAAA-MM-DD».
- Sube la rama y abre un pull request contra `main` titulado «Novedades del AAAA-MM-DD». En la
  descripción: cuántas novedades hay de cada tipo, qué regiones cubren y cualquier dato que no pudiste
  confirmar y por eso quedó fuera.
- No hagas el merge ni lo apruebes: lo decide el dueño del repositorio.
- No toques ningún otro archivo. Si crees que el panel o el formato necesitan un cambio, dilo en la
  descripción del pull request en vez de hacerlo.
