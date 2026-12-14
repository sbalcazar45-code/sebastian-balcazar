// Panel de artistas (artistas.html): entrar con el correo, editar el perfil, enviarlo a revisión y
// pagar la membresía. Si la cuenta es del equipo (GM_ADMIN_EMAILS), muestra además la revisión.
import { GEN } from "../data/genres.js";
import { PLATFORMS, MAX_TRACKS, MAX_RELEASES, MAX_EVENTS, EV_LIM, checkProfile } from "../lib/artists.js";
import { esc } from "../lib/util.js";
import { takeFromHash, signedIn, logout, api } from "./session.js";

const $ = (id) => document.getElementById(id);
const STATUS = {
  draft: ["Borrador sin enviar", ""],
  pending: ["En revisión", "wait"],
  approved: ["Publicado", "ok"],
  rejected: ["Necesita cambios", "no"],
  suspended: ["Suspendido", "no"],
};
let me = null;

/* ---------- formulario ---------- */
function buildForm() {
  $("fGen").innerHTML += GEN.map((g, i) => `<option value="${i}">${esc(g.n)}</option>`).join("");
  fetch("/data/index.json")
    .then((r) => (r.ok ? r.json() : null))
    .then((ix) => {
      const names = (ix?.countries || []).map((c) => c[0]).sort((a, b) => a.localeCompare(b, "es"));
      const keep = $("fCountry").value;
      $("fCountry").innerHTML =
        `<option value="">Elige tu país</option>` + names.map((n) => `<option>${esc(n)}</option>`).join("");
      $("fCountry").value = keep || $("fCountry").dataset.want || "";
    })
    .catch(() => {});
  $("fTracks").innerHTML = Array.from(
    { length: MAX_TRACKS },
    (_, i) =>
      `<div class="trk"><label>Título ${i + 1}<input data-t="title" maxlength="100"></label><label>Video en YouTube<input data-t="url" type="url" inputmode="url" placeholder="https://youtu.be/…"></label><label>Año<input data-t="year" type="number" min="1900" max="2100"></label></div>`,
  ).join("");
  $("fLinks").innerHTML = PLATFORMS.map(
    (p) =>
      `<label>${esc(p.n)}<input data-l="${p.k}" type="url" inputmode="url" placeholder="https://${p.hosts ? p.hosts[0] : "tusitio.com"}/…"></label>`,
  ).join("");
  $("fRels").innerHTML = Array.from(
    { length: MAX_RELEASES },
    (_, i) =>
      `<div class="rel"><label>Lanzamiento ${i + 1}<input data-r="title" maxlength="100"></label><label>Fecha<input data-r="date" type="date"></label><label>Enlace<input data-r="url" type="url" inputmode="url" placeholder="https://"></label></div>`,
  ).join("");
}

// una fila de evento (se agregan con «Agregar un evento»)
const evRow = (e = {}) => {
  const d = document.createElement("div");
  d.className = "card";
  d.innerHTML = `<div class="grid2"><label>Nombre del evento<input data-e="title" maxlength="${EV_LIM.title}"></label><label>Recinto <small>Sala, teatro, bar o festival</small><input data-e="venue" maxlength="${EV_LIM.venue}"></label></div>
    <div class="grid2"><label>Fecha<input data-e="date" type="date"></label><label>Termina <small>Opcional, si dura varios días</small><input data-e="until" type="date"></label><label>Hora<input data-e="time" type="time"></label></div>
    <div class="grid2"><label>Ciudad <small>Si es otra que la tuya</small><input data-e="city" maxlength="60"></label><label>País<input data-e="country" maxlength="60"></label><label>Precio <small>«Desde $10.000», «Gratis»…</small><input data-e="price" maxlength="${EV_LIM.price}"></label></div>
    <label>Enlace para comprar entradas <small>Tu ticketera (Passline, Puntoticket, Eventbrite, Ticketmaster…)</small><input data-e="tickets" type="url" inputmode="url" placeholder="https://"></label>
    <label>Detalles <small>Opcional: invitados, edad mínima, cómo llegar…</small><input data-e="info" maxlength="${EV_LIM.info}"></label>
    <button type="button" class="ghost" data-delev>Quitar este evento</button>`;
  for (const i of d.querySelectorAll("[data-e]")) i.value = e[i.dataset.e] || "";
  return d;
};
const addEv = (e) => {
  if ($("fEvents").children.length >= MAX_EVENTS) return;
  $("fEvents").append(evRow(e));
  $("addEv").hidden = $("fEvents").children.length >= MAX_EVENTS;
};
$("addEv").onclick = () => addEv();
$("fEvents").addEventListener("click", (e) => {
  const b = e.target.closest("[data-delev]");
  if (!b) return;
  b.closest(".card").remove();
  $("addEv").hidden = false;
});

const readForm = () => ({
  name: $("fName").value,
  country: $("fCountry").value,
  city: $("fCity").value,
  gen: $("fGen").value === "" ? -1 : Number($("fGen").value),
  sub: $("fSub").value,
  bio: $("fBio").value,
  tracks: [...$("fTracks").children].map((r) => ({
    title: r.querySelector('[data-t="title"]').value,
    url: r.querySelector('[data-t="url"]').value,
    year: Number(r.querySelector('[data-t="year"]').value) || 0,
  })),
  links: Object.fromEntries([...$("fLinks").querySelectorAll("[data-l]")].map((i) => [i.dataset.l, i.value])),
  releases: [...$("fRels").children].map((r) => ({
    title: r.querySelector('[data-r="title"]').value,
    date: r.querySelector('[data-r="date"]').value,
    url: r.querySelector('[data-r="url"]').value,
  })),
  events: [...$("fEvents").children].map((r) =>
    Object.fromEntries([...r.querySelectorAll("[data-e]")].map((i) => [i.dataset.e, i.value])),
  ),
  rights: $("fRights").checked,
});

function fillForm(d = {}) {
  $("fName").value = d.name || "";
  $("fCountry").dataset.want = d.country || "";
  $("fCountry").value = d.country || "";
  $("fCity").value = d.city || "";
  $("fGen").value = d.gen >= 0 ? String(d.gen) : "";
  $("fSub").value = d.sub || "";
  $("fBio").value = d.bio || "";
  [...$("fTracks").children].forEach((r, i) => {
    const t = (d.tracks || [])[i] || {};
    r.querySelector('[data-t="title"]').value = t.title || "";
    r.querySelector('[data-t="url"]').value = t.yt ? "https://youtu.be/" + t.yt : "";
    r.querySelector('[data-t="year"]').value = t.year || "";
  });
  for (const i of $("fLinks").querySelectorAll("[data-l]")) i.value = (d.links || {})[i.dataset.l] || "";
  [...$("fRels").children].forEach((r, i) => {
    const x = (d.releases || [])[i] || {};
    r.querySelector('[data-r="title"]').value = x.title || "";
    r.querySelector('[data-r="date"]').value = x.date || "";
    r.querySelector('[data-r="url"]').value = x.url || "";
  });
  $("fEvents").innerHTML = "";
  for (const e of d.events || []) addEv(e);
  if (!(d.events || []).length) addEv();
  $("fRights").checked = !!d.rights;
}

function showState() {
  const p = me.profile;
  const [txt, cls] = STATUS[p?.status || "draft"];
  $("who").textContent = me.email;
  $("status").textContent = txt;
  $("status").className = "badge " + cls;
  $("note").hidden = !(p?.note && (p.status === "rejected" || p.status === "suspended"));
  $("note").textContent = p?.note ? "Comentario de la revisión: " + p.note : "";
  $("pubLink").hidden = !(p?.published && p.slug);
  if (p?.slug) {
    const u = `${location.origin}/artista.html?a=${encodeURIComponent(p.slug)}`;
    $("pubA").href = u;
    $("pubA").textContent = u;
  }
  $("payBox").hidden = !(me.billing && !me.member);
  $("submit").disabled = p?.status === "pending" || p?.status === "suspended";
  $("submit").textContent = p?.status === "pending" ? "En revisión" : "Enviar a revisión";
  if (me.billing)
    $("price").innerHTML = "<b>Membresía de artista mensual.</b> Cancelas cuando quieras desde el correo de Polar.";
}

async function load() {
  $("login").hidden = true;
  $("panel").hidden = false;
  try {
    me = await api("/api/artista");
  } catch (e) {
    return failed(e);
  }
  fillForm(me.profile?.draft);
  showState();
  if (me.admin) setupAdmin();
}

function failed(e, where = "pMsg") {
  if (e.auth) {
    $("panel").hidden = true;
    $("admin").hidden = true;
    $("login").hidden = false;
    $("lMsg").textContent = e.message;
    return;
  }
  $(where).textContent = e.message;
}

async function save({ quiet } = {}) {
  const { errors } = checkProfile(readForm());
  if (errors.length) {
    $("pMsg").textContent = errors[0];
    return false;
  }
  $("pMsg").textContent = "Guardando…";
  try {
    const r = await api("/api/artista", { method: "PUT", body: { profile: readForm() } });
    me.profile = r.profile;
    showState();
    if (!quiet) $("pMsg").textContent = "Guardado. Cuando esté listo, envíalo a revisión.";
    return true;
  } catch (e) {
    failed(e);
    return false;
  }
}

/* ---------- revisión (equipo) ---------- */
let aState = "pending";
function setupAdmin() {
  $("admin").hidden = false;
  const tabs = [
    ["pending", "En revisión"],
    ["approved", "Publicados"],
    ["rejected", "Con cambios"],
    ["suspended", "Suspendidos"],
    ["draft", "Borradores"],
  ];
  $("aTabs").innerHTML = tabs
    .map(([k, n]) => `<button type="button" class="${k === aState ? "" : "ghost"}" data-st="${k}">${n}</button>`)
    .join("");
  $("aTabs").onclick = (e) => {
    const b = e.target.closest("[data-st]");
    if (!b) return;
    aState = b.dataset.st;
    setupAdmin();
  };
  loadAdmin();
}

const cardHTML = (r) => {
  const d = r.draft || {};
  const links = Object.entries(d.links || {})
    .map(
      ([k, u]) =>
        `<a class="plat" href="${esc(u)}" target="_blank" rel="noopener noreferrer">${esc(PLATFORMS.find((p) => p.k === k)?.n || k)}</a>`,
    )
    .join(" ");
  const tracks = (d.tracks || [])
    .map(
      (t) =>
        `<li><a href="https://www.youtube.com/watch?v=${esc(t.yt)}" target="_blank" rel="noopener noreferrer">${esc(t.title)}</a>${t.year ? ` <span class="dim">${t.year}</span>` : ""}</li>`,
    )
    .join("");
  return `<article class="card" data-uid="${esc(r.user_id)}">
    <h3>${esc(d.name || "(sin nombre)")} <span class="dim">· ${esc(d.city || "?")}, ${esc(d.country || "?")}</span></h3>
    <p class="m-0 dim">${esc(GEN[d.gen]?.n || "Sin género")}${d.sub ? " · " + esc(d.sub) : ""} · /${esc(r.slug || "")} · derechos declarados: ${d.rights ? "sí" : "no"}</p>
    ${d.bio ? `<p>${esc(d.bio)}</p>` : ""}
    <p class="row">${links}</p>
    <ol class="tracks">${tracks}</ol>
    ${(d.events || []).length ? `<p class="m-0"><b>Eventos</b></p><ol class="tracks">${d.events.map((e) => `<li>${esc(e.date)} · <b>${esc(e.title)}</b> · ${esc(e.venue)}, ${esc(e.city)}${e.price ? " · " + esc(e.price) : ""}${e.tickets ? ` · <a href="${esc(e.tickets)}" target="_blank" rel="noopener noreferrer">entradas</a>` : ""}</li>`).join("")}</ol>` : ""}
    ${r.review_note ? `<p class="dim">Nota anterior: ${esc(r.review_note)}</p>` : ""}
    <div class="grid2">
      <label>Latitud de la ciudad<input data-a="lat" value="${r.lat ?? ""}" inputmode="decimal"></label>
      <label>Longitud de la ciudad<input data-a="lng" value="${r.lng ?? ""}" inputmode="decimal"></label>
    </div>
    <label>Comentario para el artista<input data-a="note" maxlength="400"></label>
    <p class="row"><button type="button" class="ghost" data-act="geo">Buscar ciudad</button><button type="button" data-act="approve">Aprobar y publicar</button><button type="button" class="ghost" data-act="reject">Pedir cambios</button><button type="button" class="ghost" data-act="suspend">Suspender</button></p>
  </article>`;
};

async function loadAdmin() {
  $("aMsg").textContent = "Cargando…";
  try {
    const { list } = await api("/api/artistas-admin?estado=" + aState);
    $("aList").innerHTML = list.map(cardHTML).join("") || `<p class="dim">No hay perfiles en este estado.</p>`;
    $("aMsg").textContent = "";
  } catch (e) {
    failed(e, "aMsg");
  }
}

$("aList").addEventListener("click", async (e) => {
  const b = e.target.closest("[data-act]");
  if (!b) return;
  const card = b.closest("[data-uid]");
  const v = (k) => card.querySelector(`[data-a="${k}"]`).value.trim();
  b.disabled = true;
  try {
    const r = await api("/api/artistas-admin", {
      method: "POST",
      body: { user_id: card.dataset.uid, action: b.dataset.act, note: v("note"), lat: v("lat"), lng: v("lng") },
    });
    if (b.dataset.act === "geo") {
      card.querySelector('[data-a="lat"]').value = r.lat;
      card.querySelector('[data-a="lng"]').value = r.lng;
      $("aMsg").textContent = "Ubicación sugerida: " + r.label;
    } else {
      $("aMsg").textContent = "Listo.";
      loadAdmin();
    }
  } catch (err) {
    failed(err, "aMsg");
  } finally {
    b.disabled = false;
  }
});

/* ---------- inicio ---------- */
buildForm();
const hashErr = takeFromHash();
let openedAt = Date.now();
$("loginForm").onsubmit = async (e) => {
  e.preventDefault();
  const email = $("lMail").value.trim();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
    $("lMsg").textContent = "Revisa el correo: debe tener la forma nombre@dominio.com";
    return;
  }
  $("lSend").disabled = true;
  $("lMsg").textContent = "Enviando…";
  try {
    const r = await fetch("/api/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email, website: $("lWeb").value, t0: openedAt }),
    });
    const j = await r.json().catch(() => ({}));
    $("lMsg").textContent = r.ok
      ? "Listo: revisa tu correo y abre el enlace que te enviamos (mira también en spam)."
      : j.error || "No pudimos enviar el enlace.";
  } catch {
    $("lMsg").textContent = "No hay conexión. Intenta de nuevo en unos minutos.";
  } finally {
    $("lSend").disabled = false;
  }
};
$("logout").onclick = async () => {
  $("logout").disabled = true;
  await logout();
  location.reload();
};
$("pform").onsubmit = (e) => {
  e.preventDefault();
  save();
};
$("submit").onclick = async () => {
  if (!(await save({ quiet: true }))) return;
  const { errors } = checkProfile(readForm(), { submit: true });
  if (errors.length) {
    $("pMsg").textContent = errors[0];
    return;
  }
  try {
    const r = await api("/api/artista", { method: "POST", body: { action: "submit" } });
    me.profile = r.profile;
    showState();
    $("pMsg").textContent = "Enviado. Vuelve a esta página para ver si ya está publicado o si te pedimos algún cambio.";
  } catch (e) {
    if (e.data?.pay) {
      $("payBox").hidden = false;
      $("payBox").scrollIntoView({ behavior: "smooth", block: "center" });
    }
    failed(e);
  }
};
$("pay").onclick = async () => {
  $("pay").disabled = true;
  try {
    const r = await api("/api/checkout", { method: "POST", body: { plan: "artista" } });
    location.href = r.url;
  } catch (e) {
    failed(e);
    $("pay").disabled = false;
  }
};
if (new URLSearchParams(location.search).get("pago") === "gracias")
  $("pMsg").textContent = "¡Gracias! Tu pago se está confirmando; en unos minutos podrás enviar tu perfil.";
if (signedIn()) load();
else {
  $("login").hidden = false;
  if (hashErr) $("lMsg").textContent = "El enlace no sirvió (" + hashErr + "). Pide uno nuevo.";
  openedAt = Date.now();
}
// por si el enlace del correo se abre en esta misma pestaña ya abierta (solo cambia el fragmento)
addEventListener("hashchange", () => {
  if (/access_token=/.test(location.hash)) {
    takeFromHash();
    load();
  }
});
