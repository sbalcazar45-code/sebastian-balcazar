// Aplica el tema que la persona eligió (claro u oscuro) antes de pintar la página, para que no
// parpadee. Sin elección guardada manda el sistema (color-scheme en src/styles/theme.css).
// Va como script clásico en <head> de cada página; el botón está en src/ui/theme.js.
try {
  var t = JSON.parse(localStorage.getItem("gm-theme"));
  if (t === "light" || t === "dark") document.documentElement.dataset.theme = t;
} catch (e) {}
