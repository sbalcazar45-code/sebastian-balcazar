// Modos vivos: el viaje guiado (abre una ficha tras otra) y «Recorrer décadas».
// stopAll() los detiene junto con el giro del globo, cuando la persona toma el control.
import { CITIES } from "../data/places.js";
import { Y0, Y1 } from "../lib/filters.js";
import { $, RM, yearTxt } from "./core.js";
import { DATA } from "./library.js";
import { match, setYears } from "./filters.js";
import { render, showList } from "./list.js";
import { stopSpin } from "./globe.js";
import { openCard } from "./card.js";

let tourT = 0,
  tourList = [],
  tourI = 0,
  yearsT = 0;

export function stopTour() {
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
  $("tourTxt").textContent = `Viaje guiado ${tourI} de ${tourList.length}: ${CITIES[d.city][0]}, ${yearTxt(d)}`;
  openCard(d.id, true);
};
export function stopYears() {
  clearInterval(yearsT);
  yearsT = 0;
  $("playYears").setAttribute("aria-pressed", "false");
  $("playYears").textContent = "Recorrer décadas";
}
export const stopAll = () => {
  stopSpin();
  stopTour();
  stopYears();
};

export function initModes() {
  if ($("startTour"))
    $("startTour").onclick = () => {
      stopYears();
      stopSpin();
      tourList = DATA.filter(match)
        .sort((a, b) => a.year - b.year)
        .slice(0, 20);
      if (!tourList.length) return;
      tourI = 0;
      $("tourPill").hidden = false;
      stepTour();
      tourT = setInterval(stepTour, 6000);
    };
  $("stopTour").onclick = stopTour;
  $("playYears").onclick = () => {
    if (yearsT) {
      stopYears();
      return;
    }
    stopTour();
    let y = 1950;
    $("playYears").setAttribute("aria-pressed", "true");
    $("playYears").textContent = "Detener";
    const tick = () => {
      if (y > 2020) {
        stopYears();
        setYears(Y0, Y1);
        showList();
        render();
        return;
      }
      setYears(y, y + 9);
      showList();
      render();
      y += 10;
    };
    tick();
    yearsT = setInterval(tick, RM ? 2200 : 1400);
  };
}
