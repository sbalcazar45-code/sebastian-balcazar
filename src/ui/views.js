// Vistas que se pueden cerrar: diálogos, ficha de una canción, explicación de una búsqueda, lugar
// elegido, viaje guiado, mapa de calles… Cada una se registra con isOpen() y close(), y una prioridad:
// Escape cierra la de mayor prioridad que esté abierta, y el logo (volver al inicio) las cierra todas.
// Así ninguna vista queda sin salida.

const views = [];

/**
 * Registra una vista.
 * @param {{ name: string, order: number, isOpen: () => boolean, close: () => void }} v
 *   order: mayor = más arriba (se cierra primero con Escape)
 */
export function registerView(v) {
  views.push(v);
  views.sort((a, b) => b.order - a.order);
}

/** Cierra la vista abierta de mayor prioridad. Devuelve su nombre, o "" si no había ninguna. */
export function closeTop() {
  const v = views.find((x) => x.isOpen());
  if (!v) return "";
  v.close();
  return v.name;
}

/** Cierra todas las vistas abiertas, de arriba hacia abajo. Devuelve sus nombres. */
export function closeAll() {
  const out = [];
  for (const v of views)
    if (v.isOpen()) {
      v.close();
      out.push(v.name);
    }
  return out;
}

export const openViews = () => views.filter((v) => v.isOpen()).map((v) => v.name);

/**
 * Diálogos de la página (<dialog>): todos con un botón × de cierre (se agrega si falta) y que se
 * cierran con Escape (lo hace el navegador) o con un clic fuera del recuadro. canClose(dlg) puede
 * impedirlo (p. ej. la pantalla de inicio mientras no hay género elegido). Cualquier botón con
 * data-close cierra su diálogo.
 */
export function setupDialogs({ canClose = () => true, doc = document } = {}) {
  for (const dlg of doc.querySelectorAll("dialog")) {
    if (!dlg.querySelector(".xbtn")) {
      const x = doc.createElement("button");
      x.type = "button";
      x.className = "xbtn dlg-x";
      x.dataset.close = "";
      x.setAttribute("aria-label", "Cerrar");
      x.textContent = "×";
      dlg.prepend(x);
    }
    // un clic que empieza y termina fuera del recuadro (en el fondo oscuro) cierra el diálogo;
    // si se empezó a seleccionar texto adentro y se soltó afuera, no
    let downOut = false;
    const outside = (e) => {
      if (e.target !== dlg) return false;
      const r = dlg.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    dlg.addEventListener("pointerdown", (e) => (downOut = outside(e)));
    dlg.addEventListener("click", (e) => {
      if (downOut && outside(e) && canClose(dlg)) dlg.close();
      downOut = false;
    });
    registerView({
      name: "dialog:" + dlg.id,
      order: 100,
      isOpen: () => dlg.open,
      close: () => canClose(dlg) && dlg.close(),
    });
  }
  doc.addEventListener("click", (e) => {
    const b = e.target.closest && e.target.closest("[data-close]");
    const dlg = b && b.closest("dialog");
    if (dlg && canClose(dlg)) dlg.close();
  });
}

/**
 * Escape cierra la vista de arriba. Los diálogos los cierra el navegador; un campo que ya usó la
 * tecla (p. ej. el buscador, que cierra sus sugerencias) la marca con preventDefault.
 */
export function setupEscape(doc = document) {
  doc.addEventListener("keydown", (e) => {
    if (e.key !== "Escape" || e.defaultPrevented) return;
    if (doc.querySelector("dialog[open]")) return;
    if (closeTop()) e.preventDefault();
  });
}
