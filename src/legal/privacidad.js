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
