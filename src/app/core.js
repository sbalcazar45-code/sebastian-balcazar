// Lo que comparten todos los módulos de la app: el estado de los filtros y ayudas pequeñas.
// No importa ningún otro módulo de src/app/, así que se evalúa primero y no entra en ciclos.
import { CITIES } from "../data/places.js";
import { Y0, Y1 } from "../lib/filters.js";
import { store } from "../lib/util.js";

export const $ = (id) => document.getElementById(id);
export const RM = matchMedia("(prefers-reduced-motion: reduce)").matches;

// Un solo género a la vez: gen es el índice en GEN (-1 = todavía no elegido, se ve la pantalla de inicio)
// y sub el subgénero elegido dentro de él (una rama principal incluye sus ramas hijas).
export const state = {
  gen: -1,
  sub: "",
  allSubs: false,
  y0: Y0,
  y1: Y1,
  country: "",
  sort: store.get("gm-sort", "rel"),
  focus: "",
  open: "",
};

export const countryOf = (d) => CITIES[d.city][1];
export const yearTxt = (d) => (d.year ? (d.approx ? "c. " : "") + d.year : "Sin fecha");
export const xtra = (d) =>
  d.ch
    ? "Canal oficial del artista"
    : d.pl
      ? "Disco completo"
      : d.song && d.song !== d.obra
        ? `Del disco ${d.obra}`
        : "";
