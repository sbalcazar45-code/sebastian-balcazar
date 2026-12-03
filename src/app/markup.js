// Piezas de HTML y clases de Tailwind que comparten la lista, la ficha y los filtros.
// Tokens en src/styles/theme.css; btn, av, chip y opt en src/styles/components.css.
import { GEN } from "../data/genres.js";
import { CITIES } from "../data/places.js";
import { esc } from "../lib/util.js";

export const PLAY = `<svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true"><path d="M6 4l10 6-10 6z" fill="#fff"/></svg>`;
export const PAUSE = `<svg width="22" height="22" viewBox="0 0 20 20" aria-hidden="true"><path d="M6 4h3v12H6zM11 4h3v12h-3z" fill="#fff"/></svg>`;
export const EQ = `<span class="eq" aria-hidden="true"><i></i><i></i><i></i><i></i></span>`;

// Clases de la lista y la ficha.
// trk, ip, item, it, nowtag y rel también son enganches del JS (markList, clics): no se quitan.
export const TW = {
  trk: "trk group flex items-center border-b border-edge pl-3.5 [&.on]:bg-neon/10",
  ip: "ip grid size-11 flex-none cursor-pointer place-items-center rounded-full bg-(--c) transition hover:brightness-110 group-[.on]:bg-neon group-[.on]:shadow-glow group-[.on]:[&_path]:fill-void [&_.eq_i]:bg-white [&_.eq_i]:shadow-none group-[.on]:[&_.eq_i]:bg-void",
  item: "item grid w-full cursor-pointer grid-cols-[58px_minmax(0,1fr)] gap-3 border-b border-edge py-3 pr-5 pl-5 text-left transition hover:bg-raise",
  itemIn:
    "item grid w-full cursor-pointer grid-cols-[58px_minmax(0,1fr)] gap-3 py-3 pr-5 pl-2 text-left transition hover:bg-raise",
  yr: "font-mono text-[19px] leading-[1.1] font-extrabold tracking-tight tabular-nums",
  it: "it m-0 font-bold",
  is: "m-0 text-sm text-dim",
  gt: "mt-[3px] inline-flex items-center gap-1.5 text-[12.5px] font-semibold",
  dot: "size-[9px] rounded-full bg-(--c)",
  why: "mt-0.5 mb-0 text-[12.5px] text-dim",
  pend: "ml-1.5 inline-block rounded-md border border-neon-ink px-1.5 font-mono text-xs font-semibold text-neon-ink",
  now: "nowtag ml-1.5 inline-block font-mono text-xs font-bold text-pulse",
  more: "mx-5 mt-3.5 mb-5 block min-h-[46px] w-[calc(100%-40px)] cursor-pointer rounded-full border border-edge bg-deep font-bold transition hover:border-neon hover:shadow-glow",
  empty: "px-5 py-7 [&_p]:mt-0 [&_p]:mb-3",
  dl: "mt-0 mb-4 grid grid-cols-[8em_minmax(0,1fr)] gap-x-3 gap-y-1.5 text-[15px] [&_dd]:m-0 [&_dt]:text-dim",
  detload: "m-0 text-sm text-dim",
  rel: "rel mt-4.5 [&>p]:mt-0 [&>p]:mb-1.5 [&>p]:text-sm [&>p]:font-bold",
  src: "mt-2.5 mb-3.5 rounded-xl border border-dashed border-edge px-3.5 py-3 text-sm text-dim",
};

// Clases de los filtros: grupo de subgéneros (achica sus chips), su título y la fila de chips.
export const FW = {
  subs: "-mt-0.5 mb-3 border-l-[3px] border-(--c) py-0.5 pl-2.5 [&_.chip]:min-h-8 [&_.chip]:px-2.5 [&_.chip]:py-[3px] [&_.chip]:text-[13px]",
  subsP: "mt-0 mb-1.5 text-[13px] font-semibold text-dim",
  chips: "flex flex-wrap gap-1.5",
};

// color de género usado como texto: en modo claro se oscurece para leerse sobre fondo blanco
export const genText = (c) => `light-dark(color-mix(in oklab, ${c} 66%, #000), ${c})`;
export const NOWTAG = `<span class="${TW.now}">Sonando</span>`;

export const chipHTML = (label, c, attrs, pressed, n, dis) =>
  `<button class="chip" type="button" style="--c:${c}" aria-pressed="${pressed}" ${attrs} ${dis ? "disabled" : ""}><i></i>${esc(label)} <small>${n}</small></button>`;

// fila de una canción en la lista de la ficha (relacionadas y conexiones)
export const relRow = (x, label, style = "") =>
  `<button class="${TW.item}" type="button" data-id="${x.id}"><span class="${TW.yr}" style="color:${genText(GEN[x.gen].c)}${style}">${label}</span><span><p class="${TW.it}">${esc(x.song || x.obra)}</p><p class="${TW.is}">${esc(x.art)}, ${esc(CITIES[x.city][0])}</p></span></button>`;
