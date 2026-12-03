// Panel "GLOBMUSIC Plus": texto del pago (Polar, solo si /api/config dice que el cobro está activo)
// y el formulario de la lista de espera, que se guarda con /api/waitlist.

const BETA_PAY =
  "Durante la beta no hay pagos. Cuando se active, el pago lo procesa Polar (polar.sh), que actúa como vendedor autorizado: emite tu comprobante, cobra los impuestos que correspondan en tu país y te deja cancelar cuando quieras. Tendrás 14 días desde el primer pago para arrepentirte con devolución completa.";
const LIVE_PAY =
  "El pago se abre en Polar (polar.sh), que actúa como vendedor autorizado: emite tu comprobante y cobra los impuestos de tu país. Cancelas cuando quieras y tienes 14 días desde el primer pago para arrepentirte con devolución completa.";

// Revisa el formulario antes de enviarlo: devuelve el aviso para la persona, o "" si está bien.
// La API vuelve a revisar todo (api/waitlist.mjs); esto solo evita un envío que va a fallar.
export function checkMember({ email, country }) {
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return "Revisa el correo: debe tener la forma nombre@dominio.com";
  if (!country) return "Elige tu país.";
  return "";
}

// $: document.getElementById
export function setupMember($) {
  $("ppTxt").textContent = BETA_PAY;
  fetch("/api/config", { cache: "no-store" })
    .then((r) => (r.ok ? r.json() : null))
    .then((c) => {
      if (c && c.billing) {
        $("ppTxt").textContent = LIVE_PAY;
        $("ppBtn").hidden = false;
      }
    })
    .catch(() => {});
  $("ppBtn").addEventListener("click", () => {
    $("ppTxt").textContent =
      "Para suscribirte necesitas iniciar sesión. El inicio de sesión se activa en la próxima versión.";
  });

  // momento en que se abrió el panel: la API descarta envíos hechos demasiado rápido (bots)
  let openedAt = Date.now();
  $("mform").onsubmit = (e) => {
    e.preventDefault();
    const mail = $("mMail").value.trim();
    const bad = checkMember({ email: mail, country: $("mCountry").value });
    if (bad) {
      $("mMsg").textContent = bad;
      return;
    }
    const rec = {
      name: $("mName").value.trim().slice(0, 80),
      email: mail.slice(0, 120),
      country: $("mCountry").value,
      role: $("mRole").value,
    };
    const btn = $("mSave");
    btn.disabled = true;
    $("mMsg").textContent = "Guardando…";
    fetch("/api/waitlist", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ ...rec, consent: $("mOk").checked, website: $("mWeb").value, t0: openedAt }),
    })
      .then(async (r) => {
        const res = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(res.error || "No pudimos guardar tus datos. Intenta de nuevo en unos minutos.");
        $("mMsg").textContent =
          "Listo, quedaste en la lista de espera. Durante la beta no hay pagos: te escribiremos cuando se active GLOBMUSIC Plus.";
      })
      .catch((err) => {
        $("mMsg").textContent =
          err instanceof TypeError ? "No hay conexión. Intenta de nuevo en unos minutos." : err.message;
      })
      .finally(() => (btn.disabled = false));
  };
  $("openMember").onclick = () => {
    openedAt = Date.now();
    $("member").showModal();
  };
}
