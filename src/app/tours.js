// Modos vivos: el recorrido por temas (tour) y el paseo por los lustros (años).
import { CITIES } from "../data/places.js";

const $ = (id) => document.getElementById(id);

export function setupTours(app) {
  /* living modes */
  let tourT = 0,
    tourList = [],
    tourI = 0,
    yearsT = 0;
  function stopTour() {
    clearInterval(tourT);
    tourT = 0;
    $("tourPill").hidden = true;
  }
  const stepTour = () => {
    if (tourI >= tourList.length) {
      stopTour();
      return;
    }
    const d = tourList[tourI++];
    $("tourTxt").textContent = `Viaje guiado ${tourI} de ${tourList.length}: ${CITIES[d.city][0]}, ${app.yearTxt(d)}`;
    app.openCard(d.id, true);
  };
  if ($("startTour"))
    $("startTour").onclick = () => {
      stopYears();
      app.globe.auto = false;
      tourList = app.DATA.filter(app.match)
        .sort((a, b) => a.year - b.year)
        .slice(0, 20);
      if (!tourList.length) return;
      tourI = 0;
      $("tourPill").hidden = false;
      stepTour();
      tourT = setInterval(stepTour, 6000);
    };
  $("stopTour").onclick = stopTour;
  function stopYears() {
    clearInterval(yearsT);
    yearsT = 0;
    $("playYears").setAttribute("aria-pressed", "false");
    $("playYears").textContent = "Recorrer lustros";
  }
  // recorre los lustros con temas del más antiguo al más nuevo y vuelve al que estaba elegido
  $("playYears").onclick = () => {
    if (yearsT) {
      stopYears();
      return;
    }
    stopTour();
    const b = app.luBlocks(),
      back = app.luI,
      seq = b.map((x, i) => [x, i]).filter(([x]) => x.n > 0 && !x.nd);
    if (seq.length < 2) return;
    let k = 0;
    $("playYears").setAttribute("aria-pressed", "true");
    $("playYears").textContent = "Detener";
    const tick = () => {
      if (k >= seq.length) {
        stopYears();
        app.setLustro(back);
        return;
      }
      app.setLustro(seq[k++][1], true);
    };
    tick();
    yearsT = setInterval(tick, app.RM ? 2200 : 1400);
  };

  // tourT y yearsT cambian: se leen siempre a través de los getters
  return {
    stopTour,
    stopYears,
    get tourT() {
      return tourT;
    },
    get yearsT() {
      return yearsT;
    },
  };
}
