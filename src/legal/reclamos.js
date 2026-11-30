const $ = (id) => document.getElementById(id),
  TO = "sbalcazar45@gmail.com",
  q = new URLSearchParams(location.search);
if (q.get("link")) $("rLink").value = q.get("link").slice(0, 300);
if (q.get("obra")) $("rWork").value = q.get("obra").slice(0, 200);
if (q.get("motivo") === "noficial") $("rWhy").selectedIndex = 1;
$("rform").onsubmit = (e) => {
  e.preventDefault();
  const subj = "Reclamo GLOBMUSIC: " + $("rWhy").value;
  const body = [
    `Motivo: ${$("rWhy").value}`,
    `Enlace: ${$("rLink").value.trim()}`,
    `Obra o artista: ${$("rWork").value.trim() || "(sin indicar)"}`,
    `Nombre: ${$("rName").value.trim()}`,
    `Correo: ${$("rMail").value.trim()}`,
    `Actúa como: ${$("rRole").value}`,
    "",
    $("rText").value.trim(),
    "",
    "Declaro de buena fe que la información de este reclamo es correcta y, si reclamo derechos, que soy el titular o estoy autorizado para actuar en su nombre.",
  ].join("\n");
  $("rPre").textContent = "Para: " + TO + "\nAsunto: " + subj + "\n\n" + body;
  $("rOut").hidden = false;
  $("rMsg").textContent = "Abrimos tu correo con el reclamo. Revisa y envíalo.";
  location.href = "mailto:" + TO + "?subject=" + encodeURIComponent(subj) + "&body=" + encodeURIComponent(body);
};
$("rCopy").onclick = async () => {
  try {
    await navigator.clipboard.writeText($("rPre").textContent);
    $("rCopy").textContent = "Texto copiado";
  } catch (x) {
    $("rCopy").textContent = "Selecciona el texto y cópialo";
  }
};
