// Botón de la cabecera para cambiar entre modo claro y oscuro. La elección se guarda en este
// navegador (gm-theme) y public/theme.js la aplica al abrir cualquier página.
import { store } from "../lib/util.js";

const icon = (d) =>
  `<svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const SUN = icon(
  '<circle cx="12" cy="12" r="4.5"/><path d="M12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22M4.9 4.9l1.8 1.8M17.3 17.3l1.8 1.8M4.9 19.1l1.8-1.8M17.3 6.7l1.8-1.8"/>',
);
const MOON = icon('<path d="M20.5 14.5A8.5 8.5 0 0 1 9.5 3.5a8.5 8.5 0 1 0 11 11z"/>');

// tema que se ve ahora: el elegido o, si no hay, el del sistema
export const currentTheme = (root = document.documentElement, mq = matchMedia("(prefers-color-scheme: light)")) =>
  root.dataset.theme || (mq.matches ? "light" : "dark");

export function setupTheme(btn) {
  const root = document.documentElement,
    mq = matchMedia("(prefers-color-scheme: light)");
  const paint = () => {
    const light = currentTheme(root, mq) === "light";
    // muestra el modo al que se cambia, como hacen la mayoría de los sitios
    btn.innerHTML = light ? MOON : SUN;
    const label = light ? "Cambiar a modo oscuro" : "Cambiar a modo claro";
    btn.setAttribute("aria-label", label);
    btn.title = label;
  };
  btn.addEventListener("click", () => {
    const next = currentTheme(root, mq) === "light" ? "dark" : "light";
    root.dataset.theme = next;
    store.set("gm-theme", next);
    paint();
  });
  mq.addEventListener("change", paint);
  paint();
}
