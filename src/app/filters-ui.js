// Los controles de filtro: subgénero, lustro, lugar, orden, limpiar y soltar el lugar elegido.
import { stepLustro } from "../lib/lustros.js";
import { store } from "../lib/util.js";

const $ = (id) => document.getElementById(id);

export function setupFilters(app) {
  /* events */
  const setSub = (s) => {
    app.stopAll();
    app.state.sub = s;
    app.syncUrl();
    app.showList();
    app.render();
  };
  document.querySelector(".filters").addEventListener("click", (e) => {
    if (e.target.closest("#changeGen")) return app.openStart();
    if (e.target.closest("#allSubs")) {
      app.state.allSubs = !app.state.allSubs;
      app.renderChips();
      $("allSubs").focus();
      return;
    }
    const b = e.target.closest(".subitem");
    if (!b || b.dataset.s === undefined) return;
    const s = b.dataset.s,
      root = app.rootOfSub(app.treeOf(app.state.gen), s);
    // tocar el elegido lo suelta: una rama hija vuelve a su rama principal, la principal vuelve a todo el género
    setSub(app.state.sub !== s ? s : root === s ? "" : root);
  });
  $("pulse").addEventListener("click", (e) => {
    const b = e.target.closest(".subitem");
    if (b && b.dataset.ps !== undefined) setSub(b.dataset.ps);
  });
  $("luR").oninput = (e) => app.setLustro(+e.target.value);
  $("luPrev").onclick = () => app.setLustro(stepLustro(app.luBlocks(), app.luI, -1));
  $("luNext").onclick = () => app.setLustro(stepLustro(app.luBlocks(), app.luI, 1));
  $("country").onchange = (e) => {
    app.stopAll();
    app.state.country = e.target.value;
    app.state.focus = "";
    app.showList();
    app.render();
  };
  $("sort").onchange = (e) => {
    app.state.sort = e.target.value;
    app.rndSeed = Math.random();
    store.set("gm-sort", app.state.sort);
    app.render();
  };
  $("reset").onclick = () => {
    app.stopAll();
    app.state.sub = "";
    app.syncUrl();
    app.state.country = "";
    app.state.focus = "";
    $("country").value = "";
    app.showList();
    app.render();
  };
  // suelta el lugar elegido (pin o ciudad): lista completa y el globo se aleja de forma suave
  function clearFocus() {
    if (!app.state.focus) return;
    app.state.focus = "";
    app.showList();
    app.render();
    const r = app.proj.rotate();
    if (app.globe.preFocusZoom && app.globe.preFocusZoom < app.globe.zoom)
      app.flyTo([-r[0], -r[1]], app.globe.preFocusZoom);
    app.globe.preFocusZoom = 0;
  }
  $("clearFocus").onclick = clearFocus;
  return { clearFocus };
}
