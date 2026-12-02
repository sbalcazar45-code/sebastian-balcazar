// Retira el permiso para cargar YouTube: la próxima vez que toques play, se vuelve a preguntar.
document.getElementById("ytRevoke").onclick = () => {
  let had = false;
  try {
    had = localStorage.getItem("gm-yt-ok") !== null;
    localStorage.removeItem("gm-yt-ok");
  } catch (e) {}
  document.getElementById("wipeMsg").textContent = had
    ? "Listo: retiramos el permiso. La próxima vez que toques play te lo volveremos a preguntar."
    : "No habías dado permiso para YouTube en este navegador.";
};
document.getElementById("wipe").onclick = () => {
  let n = 0;
  try {
    for (const k of Object.keys(localStorage))
      if (/^gm/.test(k)) {
        localStorage.removeItem(k);
        n++;
      }
  } catch (e) {}
  document.getElementById("wipeMsg").textContent = n
    ? `Listo: borramos ${n} ${n === 1 ? "dato guardado" : "datos guardados"} en este navegador.`
    : "No había datos de GLOBMUSIC guardados en este navegador.";
};
