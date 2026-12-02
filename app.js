(function () {
"use strict";

/* ===================== Utilidades ===================== */
const cfg = window.AGENDAYA_CONFIG || {};
const configured = !!cfg.SUPABASE_URL && !/TU-PROYECTO/i.test(cfg.SUPABASE_URL) &&
                   !!cfg.SUPABASE_ANON_KEY && !/^TU_/i.test(cfg.SUPABASE_ANON_KEY);
const sb = configured ? window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY) : null;
const app = document.getElementById("app");
const nav = document.getElementById("nav");

const $ = (s, r) => (r || document).querySelector(s);
const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const DIAS = ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"];
const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const money = (n, cur) => (cur || "$") + Number(n || 0).toLocaleString("es-MX", { maximumFractionDigits: 2 });
const pad = n => String(n).padStart(2, "0");
const isoOf = d => d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
const fromIso = s => { const p = s.split("-").map(Number); return new Date(p[0], p[1] - 1, p[2]); };
const addDays = (s, n) => { const d = fromIso(s); d.setDate(d.getDate() + n); return isoOf(d); };
const fmtDate = s => { const d = fromIso(s); return DIAS[d.getDay()] + " " + d.getDate() + " " + MESES[d.getMonth()]; };
const hhmm = t => String(t || "").slice(0, 5);
const digits = s => String(s || "").replace(/\D/g, "");
const waNum = s => { const d = digits(s); if (d.length === 10) return "52" + d; return d; };
function todayIn(tz) {
  try { return new Date().toLocaleDateString("en-CA", { timeZone: tz || undefined }); }
  catch (e) { return isoOf(new Date()); }
}
function slugify(s) {
  return String(s).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40);
}
function toast(msg, bad) {
  const t = document.createElement("div");
  t.className = "toast" + (bad ? " bad" : "");
  t.textContent = msg;
  document.body.appendChild(t);
  setTimeout(() => t.remove(), 3800);
}
const msgOf = e => (e && (e.message || e.error_description)) || String(e);

/* ===================== Sesión ===================== */
let ISADMIN = false;
async function getUser() {
  const r = await sb.auth.getSession();
  return r.data.session ? r.data.session.user : null;
}
async function renderNav() {
  const u = await getUser();
  ISADMIN = false;
  if (u) {
    const r = await sb.from("platform_admins").select("user_id").eq("user_id", u.id).maybeSingle();
    ISADMIN = !!(r.data);
  }
  nav.innerHTML = u
    ? (ISADMIN ? '<a href="#/admin">Administrador</a>' : "") + '<a href="#/panel">Mi panel</a><button class="btn ghost sm" id="logout">Salir</button>'
    : '<a href="#/">Entrar</a>';
  const lo = $("#logout");
  if (lo) lo.onclick = async () => { await sb.auth.signOut(); location.hash = "#/"; renderNav(); };
}

/* ===================== Rutas ===================== */
/* ============ Restablecer contraseña (enlace del correo) ============ */
function viewResetPassword() {
  app.innerHTML = `<div class="card" style="max-width:460px"><h2>Nueva contraseña</h2>
    <form id="rp" novalidate>
      <label for="rp-1">Nueva contraseña</label>
      <div style="display:flex;gap:6px;align-items:center"><input id="rp-1" type="password" minlength="6" required style="flex:1"><button type="button" class="btn ghost sm" id="rp-eye" title="Mostrar u ocultar">👁</button></div>
      <label for="rp-2">Confírmala</label><input id="rp-2" type="password" minlength="6" required>
      <p class="err" id="rp-err" role="alert"></p>
      <div class="row"><button class="btn">Guardar contraseña</button></div>
    </form></div>`;
  $("#rp-eye").onclick = () => { const t = $("#rp-1").type === "password" ? "text" : "password"; $("#rp-1").type = t; $("#rp-2").type = t; };
  $("#rp").onsubmit = async ev => {
    ev.preventDefault();
    const p1 = $("#rp-1").value, p2 = $("#rp-2").value;
    if (p1.length < 6) { $("#rp-err").textContent = "La contraseña necesita al menos 6 caracteres."; return; }
    if (p1 !== p2) { $("#rp-err").textContent = "Las contraseñas no coinciden."; return; }
    const r = await sb.auth.updateUser({ password: p1 });
    if (r.error) { $("#rp-err").textContent = msgOf(r.error); return; }
    await sb.auth.signOut();
    toast("Contraseña actualizada. Entra con tu nueva contraseña.");
    location.hash = "#/";
    route();
  };
}
if (sb) sb.auth.onAuthStateChange((ev) => { if (ev === "PASSWORD_RECOVERY") viewResetPassword(); });

async function route() {
  window.scrollTo(0, 0);
  if (!configured) return viewSetup();
  const parts = location.hash.replace(/^#\/?/, "").split("/");
  try {
    if (parts[0] === "n" && parts[1]) return await viewPublic(decodeURIComponent(parts[1]));
    if (parts[0] === "panel") return await viewPanel();
    if (parts[0] === "admin") return await viewAdmin();
    return await viewHome();
  } catch (e) {
    app.innerHTML = '<div class="card bad"><h2>Algo salió mal</h2><p>' + esc(msgOf(e)) + "</p></div>";
  }
}
window.addEventListener("hashchange", route);

function viewSetup() {
  app.innerHTML = `<div class="card warn setup"><h1>Falta conectar la base de datos</h1>
    <p>Abre el archivo <code>config.js</code> y pega la URL y la clave pública (anon) de tu proyecto de Supabase.
    Los pasos completos están en el archivo <code>LEEME.md</code>.</p></div>`;
}

/* ===================== Inicio: entrar / crear cuenta ===================== */
async function viewHome() {
  await renderNav();
  if (await getUser()) { location.hash = "#/panel"; return; }
  let mode = "signup", error = "", info = "";
  function draw() {
    app.innerHTML = `<div class="hero"><h1>Agenda de citas para tu negocio</h1>
      <p class="sub">Tus clientes reservan solos desde un link, con tus servicios, precios y fotos. Tú ves todo en un panel.</p></div>
      <div class="card" style="max-width:460px">
      <div class="tabs" role="tablist" style="margin-top:0">
        <button type="button" data-mode="signup" aria-selected="${mode === "signup"}">Crear cuenta</button>
        <button type="button" data-mode="login" aria-selected="${mode === "login"}">Ya tengo cuenta</button>
      </div>
      <form id="auth" novalidate>
        ${mode === "signup" ? `<label for="a-biz">Nombre del negocio</label><input id="a-biz" autocomplete="organization" required>
        <label for="a-slug">Tu link de reservas</label><input id="a-slug" autocapitalize="none" required>
        <p class="hint" id="slug-hint"></p>` : ""}
        <label for="a-mail">Correo</label><input id="a-mail" type="email" autocomplete="email" required>
        <label for="a-pass">Contraseña</label>
        <div style="display:flex;gap:6px;align-items:center"><input id="a-pass" type="password" minlength="6" autocomplete="${mode === "signup" ? "new-password" : "current-password"}" required style="flex:1"><button type="button" class="btn ghost sm" id="eye" title="Mostrar u ocultar la contraseña">👁</button></div>
        ${mode === "signup" ? `<label for="a-pass2">Confirma tu contraseña</label><input id="a-pass2" type="password" minlength="6" autocomplete="new-password" required>` : ""}
        ${error ? `<p class="err" role="alert">${esc(error)}</p>` : ""}${info ? `<p class="hint" role="status">${esc(info)}</p>` : ""}
        <div class="row"><button class="btn" id="go">${mode === "signup" ? "Crear cuenta (14 días gratis)" : "Entrar"}</button></div>
        ${mode === "login" ? `<p class="hint" style="margin-top:10px"><button type="button" class="btn ghost sm" id="forgot">¿Olvidaste tu contraseña?</button></p>` : ""}
      </form></div>`;
    $$("[data-mode]").forEach(b => b.onclick = () => { mode = b.dataset.mode; error = ""; info = ""; draw(); });
    const eye = $("#eye"); if (eye) eye.onclick = () => { const t = $("#a-pass").type === "password" ? "text" : "password"; $("#a-pass").type = t; const p2 = $("#a-pass2"); if (p2) p2.type = t; };
    const fg = $("#forgot"); if (fg) fg.onclick = async () => {
      const email = $("#a-mail").value.trim();
      if (!email) { error = "Escribe tu correo y vuelve a tocar el botón."; draw(); return; }
      fg.disabled = true;
      const r = await sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname });
      if (r.error) { error = msgOf(r.error); } else { info = "Te enviamos un correo para restablecer tu contraseña. Ábrelo y sigue el enlace."; error = ""; }
      draw();
    };
    const biz = $("#a-biz"), slug = $("#a-slug");
    if (biz) {
      let touched = false;
      const hint = () => { $("#slug-hint").textContent = "Tus clientes reservarán en: …/#/n/" + (slug.value || "tu-negocio"); };
      biz.oninput = () => { if (!touched) slug.value = slugify(biz.value); hint(); };
      slug.oninput = () => { touched = true; hint(); };
      hint();
    }
    $("#auth").onsubmit = async ev => {
      ev.preventDefault();
      error = ""; info = "";
      const email = $("#a-mail").value.trim(), password = $("#a-pass").value;
      const go = $("#go"); go.disabled = true;
      try {
        if (mode === "login") {
          const r = await sb.auth.signInWithPassword({ email, password });
          if (r.error) throw r.error;
          location.hash = "#/panel";
        } else {
          const name = $("#a-biz").value.trim(), sl = slugify($("#a-slug").value);
          if (name.length < 2) throw new Error("Escribe el nombre del negocio.");
          if (sl.length < 3) throw new Error("El link debe tener al menos 3 letras o números.");
          if (password.length < 6) throw new Error("La contraseña necesita al menos 6 caracteres.");
          if ($("#a-pass2").value !== password) throw new Error("Las contraseñas no coinciden.");
          const r = await sb.auth.signUp({ email, password });
          if (r.error) throw r.error;
          try { localStorage.setItem("agendaya-pending", JSON.stringify({ name, slug: sl })); } catch (e) {}
          if (r.data.session) { location.hash = "#/panel"; }
          else { info = "Te enviamos un correo para confirmar tu cuenta. Confírmala y vuelve a entrar con “Ya tengo cuenta”."; mode = "login"; }
        }
      } catch (e) { error = msgOf(e); }
      draw();
    };
  }
  draw();
}

/* ===================== Subida de imágenes ===================== */
let BIZ = null;
async function shrink(file, max) {
  try {
    const bmp = await createImageBitmap(file);
    const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
    const c = document.createElement("canvas");
    c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
    c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
    const type = file.type === "image/png" ? "image/png" : "image/jpeg";
    const blob = await new Promise(r => c.toBlob(r, type, 0.85));
    return blob || file;
  } catch (e) { return file; }
}
async function upload(file) {
  const blob = await shrink(file, 1200);
  const type = blob.type || file.type || "image/jpeg";
  const ext = type === "image/png" ? "png" : type === "image/jpeg" ? "jpg" : (file.name.split(".").pop() || "img");
  const id = (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : String(Date.now());
  const path = BIZ.id + "/" + id + "." + ext;
  const r = await sb.storage.from("media").upload(path, blob, { contentType: type, cacheControl: "31536000" });
  if (r.error) throw r.error;
  return sb.storage.from("media").getPublicUrl(path).data.publicUrl;
}

/* ===================== Formularios genéricos ===================== */
function fieldHtml(f, val) {
  const id = "f_" + f.key, v = val == null ? "" : val;
  const req = f.required ? " required" : "";
  switch (f.type) {
    case "textarea": return `<label for="${id}">${f.label}</label><textarea id="${id}" rows="3">${esc(v)}</textarea>`;
    case "checkbox": return `<label class="chk"><input type="checkbox" id="${id}" ${val ? "checked" : ""}> ${f.label}</label>`;
    case "select": return `<label for="${id}">${f.label}</label><select id="${id}">${f.options.map(o => `<option value="${esc(o[0])}" ${String(o[0]) === String(v) ? "selected" : ""}>${esc(o[1])}</option>`).join("")}</select>`;
    case "image": return `<label for="${id}">${f.label}</label>${v ? `<img class="thumb" src="${esc(v)}" alt="">` : ""}<input type="file" id="${id}" accept="image/*">`;
    default: return `<label for="${id}">${f.label}</label><input id="${id}" type="${f.type || "text"}" value="${esc(v)}"${f.step ? ` step="${f.step}"` : ""}${f.min != null ? ` min="${f.min}"` : ""}${f.max != null ? ` max="${f.max}"` : ""}${req}>`;
  }
}
async function readFields(fields, current, root) {
  const out = {};
  for (const f of fields) {
    const el = $("#f_" + f.key, root);
    if (f.type === "checkbox") out[f.key] = el.checked;
    else if (f.type === "image") {
      const file = el.files && el.files[0];
      out[f.key] = file ? await upload(file) : ((current && current[f.key]) || null);
    } else if (f.type === "number") out[f.key] = el.value === "" ? null : Number(el.value);
    else out[f.key] = el.value.trim() === "" ? null : el.value.trim();
    if (f.required && out[f.key] == null) throw new Error(f.label + " es obligatorio.");
  }
  return out;
}

function crud(box, o) {
  let rows = [], editing = undefined;
  async function load() {
    let q = sb.from(o.table).select("*").eq("business_id", BIZ.id);
    o.order.forEach(c => { q = q.order(c); });
    const r = await q;
    if (r.error) { toast(msgOf(r.error), true); return; }
    rows = r.data; draw();
  }
  function draw() {
    box.innerHTML = `<div class="card"><div class="head"><h2>${o.title}</h2><button class="btn sm" id="add">Agregar</button></div>
      ${o.hint ? `<p class="hint">${o.hint}</p>` : ""}
      <div>${rows.length ? rows.map(r => `<div class="item ${o.photo && o.photo(r) ? "" : "nophoto"}">${o.photo && o.photo(r) ? `<img class="ph" src="${esc(o.photo(r))}" alt="">` : ""}<div>${o.row(r)}</div>
        <div class="acts"><button data-edit="${r.id}">Editar</button><button data-del="${r.id}">Eliminar</button></div></div>`).join("") : `<p class="empty">${o.empty}</p>`}</div></div>
      <div id="formbox"></div>`;
    $("#add", box).onclick = () => openForm(null);
    $$("[data-edit]", box).forEach(b => b.onclick = () => openForm(rows.find(r => r.id === b.dataset.edit)));
    $$("[data-del]", box).forEach(b => b.onclick = () => del(b.dataset.del));
    if (editing !== undefined) openForm(editing);
  }
  function openForm(rec) {
    editing = rec;
    const fb = $("#formbox", box);
    fb.innerHTML = `<form class="card" id="cform" novalidate><h2>${rec ? "Editar" : "Nuevo"}</h2>
      <div class="two">${o.fields.map(f => fieldHtml(f, rec ? rec[f.key] : (o.defaults || {})[f.key])).join("")}</div>
      <p class="err" id="cerr" role="alert"></p>
      <div class="row"><button class="btn" id="csave">Guardar</button><button type="button" class="btn ghost" id="ccancel">Cancelar</button></div></form>`;
    fb.scrollIntoView({ behavior: "smooth", block: "nearest" });
    $("#ccancel", fb).onclick = () => { editing = undefined; fb.innerHTML = ""; };
    $("#cform", fb).onsubmit = async ev => {
      ev.preventDefault();
      const btn = $("#csave", fb); btn.disabled = true; $("#cerr", fb).textContent = "";
      try {
        let vals = await readFields(o.fields, rec, fb);
        if (o.beforeSave) vals = o.beforeSave(vals);
        const r = rec ? await sb.from(o.table).update(vals).eq("id", rec.id)
                      : await sb.from(o.table).insert(Object.assign({ business_id: BIZ.id }, vals));
        if (r.error) throw r.error;
        editing = undefined; toast("Guardado"); await load();
      } catch (e) {
        $("#cerr", fb).textContent = e.code === "23505" ? "Ya existe un registro igual." : msgOf(e);
        btn.disabled = false;
      }
    };
  }
  async function del(id) {
    if (!window.confirm("¿Eliminar este registro?")) return;
    const r = await sb.from(o.table).delete().eq("id", id);
    if (r.error) toast(msgOf(r.error), true); else { toast("Eliminado"); await load(); }
  }
  load();
}

/* ===================== Panel del negocio ===================== */
let TAB = "agenda", AG_RANGE = "next";
const planCache = {};

async function viewPanel() {
  const u = await getUser();
  if (!u) { location.hash = "#/"; return; }
  await renderNav();
  let r = await sb.from("businesses").select("*").eq("owner_id", u.id).maybeSingle();
  if (r.error) throw r.error;
  let b = r.data;
  if (!b) {
    b = await createPending();
    if (!b) {
      if (ISADMIN) { location.hash = "#/admin"; return; }
      return viewCreateBusiness();
    }
  }
  BIZ = b;
  if (!planCache.list) { const p = await sb.from("plans").select("*"); planCache.list = p.data || []; }
  const plan = planCache.list.find(p => p.id === BIZ.plan_id) || { name: BIZ.plan_id, promos: false, max_staff: 2 };
  const days = Math.ceil((new Date(BIZ.expires_at) - new Date()) / 864e5);
  const link = location.origin + location.pathname + "#/n/" + BIZ.slug;
  let banner = "";
  if (BIZ.status === "suspended") banner = `<div class="card bad"><b>Cuenta suspendida.</b> Tus clientes no pueden reservar. Contacta al administrador para reactivarla.</div>`;
  else if (days < -3) banner = `<div class="card bad"><b>Tu cuenta venció.</b> Las reservas están pausadas hasta que registres tu pago.</div>`;
  else if (days <= 0) banner = `<div class="card warn"><b>Tu cuenta venció.</b> Tienes unos días de gracia; paga pronto para no perder reservas.</div>`;
  else if (BIZ.status === "trial") banner = `<div class="card warn">Prueba gratis: te quedan <b>${days}</b> día${days === 1 ? "" : "s"}.</div>`;
  else if (days <= 7) banner = `<div class="card warn">Tu plan vence en <b>${days}</b> día${days === 1 ? "" : "s"}.</div>`;

  app.innerHTML = `<div class="head"><div><h1>${esc(BIZ.name)}</h1>
      <p class="sub">Plan ${esc(plan.name)} · <span class="pill ${esc(BIZ.status)}">${esc(BIZ.status)}</span></p></div>
      <div class="acts"><a href="${esc(link)}" target="_blank" rel="noopener">Ver mi página</a><button id="copylink">Copiar link</button></div></div>
    ${banner}
    <div class="tabs" role="tablist" id="tabs">${[["agenda", "Agenda"], ["servicios", "Servicios"], ["equipo", "Profesionales"], ["promos", "Promociones"], ["galeria", "Fotos"], ["bloqueos", "Bloqueos"], ["perfil", "Perfil"]]
      .map(t => `<button role="tab" data-tab="${t[0]}" aria-selected="${t[0] === TAB}">${t[1]}</button>`).join("")}</div>
    <div id="tab"></div>`;
  $("#copylink").onclick = async () => {
    try { await navigator.clipboard.writeText(link); toast("Link copiado"); } catch (e) { toast(link); }
  };
  $$("[data-tab]").forEach(b => b.onclick = () => { TAB = b.dataset.tab; $$("[data-tab]").forEach(x => x.setAttribute("aria-selected", String(x === b))); drawTab(plan); });
  drawTab(plan);
  if (window.__ayRT !== BIZ.id) {
    window.__ayRT = BIZ.id;
    try { sb.removeAllChannels(); } catch (e) {}
    sb.channel("citas-" + BIZ.id)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "appointments", filter: "business_id=eq." + BIZ.id }, payload => {
        const a = payload.new || {};
        toast("🆕 Nueva cita: " + (a.service_name || "") + " — " + (a.appt_date || "") + " " + hhmm(a.start_time));
        try { if (navigator.vibrate) navigator.vibrate(200); } catch (e) {}
        const bx = $("#tab"); if (bx && TAB === "agenda") tabAgenda(bx);
      })
      .subscribe();
  }
}

async function createPending() {
  let p = null;
  try { p = JSON.parse(localStorage.getItem("agendaya-pending") || "null"); } catch (e) {}
  if (!p) return null;
  const r = await sb.rpc("create_business", { p_name: p.name, p_slug: p.slug });
  try { localStorage.removeItem("agendaya-pending"); } catch (e) {}
  if (r.error) { toast(msgOf(r.error), true); return null; }
  const q = await sb.from("businesses").select("*").eq("id", r.data).maybeSingle();
  return q.data;
}

function viewCreateBusiness() {
  app.innerHTML = `<div class="card" style="max-width:460px"><h2>Crea tu negocio</h2>
    <form id="cb" novalidate><label for="c-name">Nombre del negocio</label><input id="c-name" required>
    <label for="c-slug">Tu link de reservas</label><input id="c-slug" required>
    <p class="err" id="c-err" role="alert"></p><div class="row"><button class="btn">Crear</button></div></form></div>`;
  $("#c-name").oninput = () => { $("#c-slug").value = slugify($("#c-name").value); };
  $("#cb").onsubmit = async ev => {
    ev.preventDefault();
    const r = await sb.rpc("create_business", { p_name: $("#c-name").value, p_slug: slugify($("#c-slug").value) });
    if (r.error) { $("#c-err").textContent = msgOf(r.error); return; }
    route();
  };
}

function drawTab(plan) {
  const box = $("#tab");
  const fn = { agenda: tabAgenda, servicios: tabServicios, equipo: tabEquipo, promos: tabPromos, galeria: tabGaleria, bloqueos: tabBloqueos, perfil: tabPerfil }[TAB];
  fn(box, plan);
}

async function tabAgenda(box) {
  const today = todayIn(BIZ.timezone);
  let q = sb.from("appointments").select("*").eq("business_id", BIZ.id);
  q = AG_RANGE === "next"
    ? q.gte("appt_date", today).order("appt_date").order("start_time")
    : q.lt("appt_date", today).gte("appt_date", addDays(today, -30)).order("appt_date", { ascending: false }).order("start_time");
  const r = await q;
  if (r.error) { box.innerHTML = '<p class="err">' + esc(msgOf(r.error)) + "</p>"; return; }
  const list = r.data, cur = BIZ.currency;
  const vKey = "agendaya-visto-" + BIZ.id;
  let visto = null;
  try { visto = localStorage.getItem(vKey); if (!visto) { visto = new Date().toISOString(); localStorage.setItem(vKey, visto); } } catch (e) {}
  const esNueva = a => !!visto && !!a.created_at && a.created_at > visto && a.status !== "cancelada";
  const nuevas = list.filter(esNueva);
  const bannerNuevas = (AG_RANGE === "next" && nuevas.length) ? `<div class="card warn" style="display:flex;justify-content:space-between;align-items:center;gap:10px"><span>🔔 Tienes <b>${nuevas.length}</b> cita${nuevas.length === 1 ? "" : "s"} nueva${nuevas.length === 1 ? "" : "s"} desde tu última visita.</span><button class="btn sm" id="marcar-vistas">Marcar como vistas</button></div>` : "";
  const live = a => a.status !== "cancelada";
  const hoy = list.filter(a => a.appt_date === today && live(a));
  const tiles = AG_RANGE === "next" ? `<div class="tiles">
    <div class="tile"><small>Citas hoy</small><strong>${hoy.length}</strong></div>
    <div class="tile"><small>Ingreso estimado hoy</small><strong>${money(hoy.reduce((s, a) => s + Number(a.price), 0), cur)}</strong></div>
    <div class="tile"><small>Por confirmar</small><strong>${list.filter(a => a.status === "pendiente").length}</strong></div>
    <div class="tile"><small>Próximas</small><strong>${list.filter(a => live(a)).length}</strong></div></div>` : "";
  const byDay = {};
  list.forEach(a => (byDay[a.appt_date] = byDay[a.appt_date] || []).push(a));
  const acts = a => (a.status === "pendiente" ? `<button data-st="confirmada" data-id="${a.id}">Confirmar</button>` : "") +
    (a.status === "confirmada" ? `<button data-st="completada" data-id="${a.id}">Completar</button>` : "") +
    (a.status !== "cancelada" && a.status !== "completada" ? `<button data-st="cancelada" data-id="${a.id}">Cancelar</button>` : "") +
    (a.status === "pendiente" || a.status === "confirmada" ? `<button data-reag="${a.id}">Reagendar</button>` : "") +
    `<a href="https://wa.me/${waNum(a.customer_phone)}?text=${encodeURIComponent("Hola " + a.customer_name + ", te escribimos de " + BIZ.name + " por tu cita de " + a.service_name + " el " + fmtDate(a.appt_date) + " a las " + hhmm(a.start_time) + ".")}" target="_blank" rel="noopener">WhatsApp</a>`;
  box.innerHTML = bannerNuevas + tiles + `<div class="card"><div class="head"><h2>${AG_RANGE === "next" ? "Próximas citas" : "Últimos 30 días"}</h2>
    <select id="range" style="width:auto"><option value="next" ${AG_RANGE === "next" ? "selected" : ""}>Próximas</option><option value="past" ${AG_RANGE === "past" ? "selected" : ""}>Historial</option></select></div>
    ${Object.keys(byDay).length ? Object.keys(byDay).map(d => `<h3 style="margin-top:16px">${d === today ? "Hoy" : fmtDate(d)}</h3>` +
      byDay[d].map(a => `<div class="item nophoto"><div><b>${hhmm(a.start_time)}</b> · ${esc(a.customer_name)} <span class="pill ${a.status}">${a.status}</span>${esNueva(a) ? ' <span class="pill" style="background:#ffe9a8;color:#7a5200">Nueva</span>' : ""}<br>
        <small>${esc(a.service_name)} con ${esc(a.staff_name)} · ${money(a.price, cur)}${a.coupon_code ? " · cupón " + esc(a.coupon_code) : ""} · ${esc(a.customer_phone)}</small></div>
        <div class="acts">${acts(a)}</div></div>`).join("")).join("") : '<p class="empty">No hay citas.</p>'}</div><div id="reag-box"></div>`;
  $("#range", box).onchange = e => { AG_RANGE = e.target.value; tabAgenda(box); };
  const mv = $("#marcar-vistas", box); if (mv) mv.onclick = () => { try { localStorage.setItem(vKey, new Date().toISOString()); } catch (e) {} tabAgenda(box); };
  $$("[data-st]", box).forEach(b => b.onclick = async () => {
    const u = await sb.from("appointments").update({ status: b.dataset.st }).eq("id", b.dataset.id);
    if (u.error) toast(msgOf(u.error), true); else tabAgenda(box);
  });
  $$("[data-reag]", box).forEach(b => b.onclick = () => {
    const a = list.find(x => x.id === b.dataset.reag);
    if (a) abrirReagendar(a, box);
  });
}

async function abrirReagendar(a, box) {
  const cont = $("#reag-box", box);
  if (!cont) return;
  if (!a.service_id || !a.staff_id) { toast("Esa cita ya no tiene servicio o profesional activo.", true); return; }
  const rb = await sb.from("blocked_days").select("block_date,start_time").eq("business_id", BIZ.id).gte("block_date", todayIn(BIZ.timezone));
  const fullBlocked = new Set((rb.data || []).filter(x => !x.start_time).map(x => x.block_date));
  const today = todayIn(BIZ.timezone);
  const days = [];
  for (let i = 0; days.length < 14 && i < 40; i++) { const d = addDays(today, i); if (!(BIZ.closed_days || []).includes(fromIso(d).getDay()) && !fullBlocked.has(d)) days.push(d); }
  cont.innerHTML = `<div class="card" style="border:2px solid var(--teal)"><h2>Reagendar cita</h2>
    <p class="sub">${esc(a.service_name)} con ${esc(a.staff_name)} · Cliente: ${esc(a.customer_name)} · Actual: ${fmtDate(a.appt_date)} ${hhmm(a.start_time)}</p>
    <label for="rg-date">Nueva fecha</label><select id="rg-date">${days.map(d => `<option value="${d}" ${d === a.appt_date ? "selected" : ""}>${fmtDate(d)}</option>`).join("")}</select>
    <label for="rg-time">Nueva hora</label><select id="rg-time"><option value="">Cargando…</option></select>
    <p class="err" id="rg-err" role="alert"></p>
    <div class="row"><button class="btn" id="rg-go">Guardar nuevo horario</button><button class="btn ghost" id="rg-cancel">Cerrar</button></div></div>`;
  cont.scrollIntoView({ behavior: "smooth", block: "start" });
  const sel = $("#rg-date", cont), tsel = $("#rg-time", cont);
  async function cargarHoras() {
    tsel.innerHTML = '<option value="">Cargando…</option>';
    const r = await sb.rpc("get_available_slots", { p_business: BIZ.id, p_staff: a.staff_id, p_service: a.service_id, p_date: sel.value });
    const slots = (r.data || []).map(x => x.slot);
    tsel.innerHTML = slots.length ? slots.map(s => `<option value="${hhmm(s)}">${hhmm(s)}</option>`).join("") : '<option value="">Sin horarios libres</option>';
  }
  sel.onchange = cargarHoras;
  $("#rg-cancel", cont).onclick = () => { cont.innerHTML = ""; };
  $("#rg-go", cont).onclick = async () => {
    if (!tsel.value) { $("#rg-err", cont).textContent = "Elige una hora disponible."; return; }
    const r = await sb.rpc("reschedule_appointment", { p_id: a.id, p_date: sel.value, p_time: tsel.value });
    if (r.error) { $("#rg-err", cont).textContent = msgOf(r.error); return; }
    toast("Cita reagendada al " + fmtDate(sel.value) + " " + tsel.value);
    tabAgenda(box);
  };
  cargarHoras();
}

async function tabBloqueos(box) {
  const today = todayIn(BIZ.timezone);
  const r = await sb.from("blocked_days").select("*").eq("business_id", BIZ.id).gte("block_date", today).order("block_date").order("start_time");
  const list = r.data || [];
  box.innerHTML = `<div class="card"><h2>Bloquear fechas</h2>
    <p class="sub">En los días y horas bloqueados nadie puede apartar citas: no aparecen como disponibles en tu página. Sirve para festivos, vacaciones o compromisos.</p>
    <form id="blq" novalidate>
      <label for="b-date">Fecha</label><input id="b-date" type="date" min="${today}" required>
      <label style="display:flex;gap:8px;align-items:center;margin-top:10px"><input type="checkbox" id="b-all" checked style="width:auto"> Todo el día</label>
      <div id="b-hours" style="display:none;gap:10px;margin-top:6px">
        <div style="flex:1"><label for="b-from">Desde</label><input id="b-from" type="time" value="09:00"></div>
        <div style="flex:1"><label for="b-to">Hasta</label><input id="b-to" type="time" value="13:00"></div>
      </div>
      <label for="b-reason">Motivo (opcional)</label><input id="b-reason" placeholder="Ej. Día festivo, vacaciones…">
      <p class="err" id="b-err" role="alert"></p>
      <div class="row"><button class="btn">Bloquear</button></div>
    </form></div>
    <div class="card"><h2>Bloqueos próximos</h2>
    ${list.length ? list.map(x => `<div class="item nophoto"><div><b>${fmtDate(x.block_date)}</b> · ${x.start_time ? hhmm(x.start_time) + " a " + hhmm(x.end_time) : "Todo el día"}${x.reason ? `<br><small>${esc(x.reason)}</small>` : ""}</div><div class="acts"><button data-delbloq="${x.id}">Quitar</button></div></div>`).join("") : '<p class="empty">No tienes fechas bloqueadas.</p>'}</div>`;
  const all = $("#b-all", box), hours = $("#b-hours", box);
  all.onchange = () => { hours.style.display = all.checked ? "none" : "flex"; };
  $("#blq", box).onsubmit = async ev => {
    ev.preventDefault();
    const fecha = $("#b-date", box).value;
    if (!fecha) { $("#b-err", box).textContent = "Elige la fecha."; return; }
    const row = { business_id: BIZ.id, block_date: fecha, reason: $("#b-reason", box).value.trim() || null, start_time: null, end_time: null };
    if (!all.checked) {
      row.start_time = $("#b-from", box).value; row.end_time = $("#b-to", box).value;
      if (!row.start_time || !row.end_time || row.end_time <= row.start_time) { $("#b-err", box).textContent = "Revisa las horas: la de fin debe ser después de la de inicio."; return; }
    }
    const ins = await sb.from("blocked_days").insert(row);
    if (ins.error) { $("#b-err", box).textContent = msgOf(ins.error); return; }
    toast("Fecha bloqueada");
    tabBloqueos(box);
  };
  $$("[data-delbloq]", box).forEach(b => b.onclick = async () => {
    const d = await sb.from("blocked_days").delete().eq("id", b.dataset.delbloq);
    if (d.error) toast(msgOf(d.error), true); else tabBloqueos(box);
  });
}

function tabServicios(box) {
  crud(box, {
    table: "services", title: "Servicios y precios", order: ["name"],
    empty: "Aún no tienes servicios. Agrega el primero para que tus clientes puedan reservar.",
    hint: "Esto es lo que tus clientes ven al reservar.",
    defaults: { active: true, duration_min: 30 },
    photo: r => r.photo_url,
    row: r => `<b>${esc(r.name)}</b> ${r.active ? "" : '<span class="pill cancelada">oculto</span>'}<br><small>${r.duration_min} min · ${money(r.price, BIZ.currency)}</small>`,
    fields: [
      { key: "name", label: "Nombre del servicio", required: true },
      { key: "duration_min", label: "Duración (minutos)", type: "number", min: 5, step: 5, required: true },
      { key: "price", label: "Precio", type: "number", min: 0, step: "0.01", required: true },
      { key: "photo_url", label: "Foto (opcional)", type: "image" },
      { key: "description", label: "Descripción (opcional)", type: "textarea" },
      { key: "active", label: "Visible para los clientes", type: "checkbox" }
    ]
  });
}

function tabEquipo(box, plan) {
  crud(box, {
    table: "staff", title: "Profesionales", order: ["name"],
    empty: "Agrega a quienes atienden citas. Cada uno tiene su propia agenda.",
    hint: `Tu plan permite hasta ${plan.max_staff} profesionales activos.`,
    defaults: { active: true },
    photo: r => r.photo_url,
    row: r => `<b>${esc(r.name)}</b> ${r.active ? "" : '<span class="pill cancelada">inactivo</span>'}`,
    fields: [
      { key: "name", label: "Nombre", required: true },
      { key: "photo_url", label: "Foto (opcional)", type: "image" },
      { key: "active", label: "Recibe citas", type: "checkbox" }
    ]
  });
}

async function tabPromos(box, plan) {
  if (!plan.promos) {
    box.innerHTML = `<div class="card warn"><h2>Promociones</h2><p>Los cupones de descuento están disponibles en el plan Pro. Pide a tu administrador que cambie tu plan.</p></div>`;
    return;
  }
  const s = await sb.from("services").select("id,name").eq("business_id", BIZ.id).order("name");
  const opts = [["", "Todos los servicios"]].concat((s.data || []).map(x => [x.id, x.name]));
  const names = {}; (s.data || []).forEach(x => { names[x.id] = x.name; });
  crud(box, {
    table: "coupons", title: "Cupones de descuento", order: ["created_at"],
    empty: "Aún no tienes cupones. Crea uno y compártelo con tus clientes.",
    hint: "El cliente escribe el código al reservar y el descuento se aplica solo.",
    defaults: { active: true, kind: "percent" },
    row: r => `<b>${esc(r.code)}</b> · ${r.kind === "percent" ? r.value + "%" : money(r.value, BIZ.currency)} de descuento ${r.active ? "" : '<span class="pill cancelada">pausado</span>'}<br>
      <small>${r.service_id ? esc(names[r.service_id] || "Un servicio") : "Todos los servicios"} · usado ${r.uses}${r.max_uses ? " de " + r.max_uses : ""} veces${r.ends_on ? " · hasta " + fmtDate(r.ends_on) : ""}</small>`,
    beforeSave: v => { v.code = v.code.toUpperCase().replace(/\s+/g, ""); return v; },
    fields: [
      { key: "code", label: "Código (ej. PRIMERA10)", required: true },
      { key: "kind", label: "Tipo de descuento", type: "select", options: [["percent", "Porcentaje (%)"], ["amount", "Monto fijo"]] },
      { key: "value", label: "Valor", type: "number", min: 1, step: "0.01", required: true },
      { key: "service_id", label: "Aplica a", type: "select", options: opts },
      { key: "starts_on", label: "Desde (opcional)", type: "date" },
      { key: "ends_on", label: "Hasta (opcional)", type: "date" },
      { key: "max_uses", label: "Máximo de usos (opcional)", type: "number", min: 1 },
      { key: "active", label: "Activo", type: "checkbox" }
    ]
  });
}

function tabGaleria(box) {
  crud(box, {
    table: "gallery", title: "Fotos de tu negocio", order: ["created_at"],
    empty: "Sube fotos del local o de tus trabajos. Se muestran en tu página de reservas.",
    photo: r => r.photo_url,
    row: r => esc(r.caption || "Sin descripción"),
    fields: [
      { key: "photo_url", label: "Foto", type: "image", required: true },
      { key: "caption", label: "Descripción (opcional)" }
    ]
  });
}

const TZS = [["America/Mexico_City", "México (Ciudad de México)"], ["America/Lima", "Perú (Lima)"], ["America/Bogota", "Colombia"], ["America/Santiago", "Chile"],
  ["America/Argentina/Buenos_Aires", "Argentina"], ["America/Guayaquil", "Ecuador"], ["America/Caracas", "Venezuela"], ["America/New_York", "EE. UU. (Este)"], ["Europe/Madrid", "España"]];

function tabPerfil(box) {
  const b = BIZ, closed = b.closed_days || [];
  const dayOrder = [[1, "Lunes"], [2, "Martes"], [3, "Miércoles"], [4, "Jueves"], [5, "Viernes"], [6, "Sábado"], [0, "Domingo"]];
  const F = [
    { key: "name", label: "Nombre del negocio", required: true },
    { key: "slug", label: "Link de reservas", required: true },
    { key: "logo_url", label: "Logo", type: "image" },
    { key: "cover_url", label: "Foto de portada", type: "image" },
    { key: "phone", label: "WhatsApp con código de país (ej. 5215512345678)" },
    { key: "address", label: "Dirección" },
    { key: "currency", label: "Símbolo de moneda (ej. $ o S/)", required: true },
    { key: "timezone", label: "Zona horaria", type: "select", options: TZS },
    { key: "open_time", label: "Abre", type: "time", required: true },
    { key: "close_time", label: "Cierra", type: "time", required: true },
    { key: "slot_step", label: "Intervalo entre citas (min)", type: "select", options: [[15, "15"], [30, "30"], [60, "60"]] },
    { key: "description", label: "Descripción corta", type: "textarea" },
    { key: "show_prices", label: "Mostrar precios a los clientes", type: "checkbox" }
  ];
  const cur = Object.assign({}, b, { open_time: hhmm(b.open_time), close_time: hhmm(b.close_time) });
  box.innerHTML = `<form class="card" id="pf" novalidate><h2>Perfil del negocio</h2>
    <div class="two">${F.map(f => fieldHtml(f, cur[f.key])).join("")}</div>
    <label>Días cerrados</label><div class="row" style="margin-top:6px">${dayOrder.map(d => `<label class="chk"><input type="checkbox" data-closed="${d[0]}" ${closed.includes(d[0]) ? "checked" : ""}> ${d[1]}</label>`).join("")}</div>
    <p class="err" id="perr" role="alert"></p><div class="row"><button class="btn" id="psave">Guardar cambios</button></div></form>`;
  $("#pf").onsubmit = async ev => {
    ev.preventDefault();
    const btn = $("#psave"); btn.disabled = true; $("#perr").textContent = "";
    try {
      const vals = await readFields(F, cur, box);
      vals.slug = slugify(vals.slug);
      if (vals.slug.length < 3) throw new Error("El link debe tener al menos 3 letras o números.");
      if (vals.close_time <= vals.open_time) throw new Error("La hora de cierre debe ser después de la de apertura.");
      vals.slot_step = Number(vals.slot_step);
      vals.closed_days = $$("[data-closed]", box).filter(x => x.checked).map(x => Number(x.dataset.closed));
      const r = await sb.from("businesses").update(vals).eq("id", BIZ.id).select().single();
      if (r.error) throw r.error;
      BIZ = r.data; toast("Perfil guardado"); viewPanel();
    } catch (e) {
      $("#perr").textContent = e.code === "23505" ? "Ese link ya está en uso. Elige otro." : msgOf(e);
      btn.disabled = false;
    }
  };
}

/* ===================== Página pública de reservas ===================== */
async function viewPublic(slug) {
  await renderNav();
  app.innerHTML = '<p class="empty">Cargando…</p>';
  const r = await sb.rpc("get_public_business", { p_slug: slug });
  const B = r.data;
  if (r.error || !B) { app.innerHTML = '<div class="card bad"><h2>No encontramos este negocio</h2><p>Revisa que el link esté bien escrito.</p></div>'; return; }
  document.title = B.name + " · Reservas";
  const P = { step: 1, svc: null, staff: null, date: null, time: null, slots: null, loading: false, name: "", phone: "", coupon: "", cinfo: null, err: "", done: null };
  if (B.staff.length === 1) P.staff = B.staff[0];
  const cur = B.currency;
  const today = todayIn(B.timezone);
  const days = []; for (let i = 0; days.length < 14 && i < 40; i++) { const d = addDays(today, i); if (!(B.closed_days || []).includes(fromIso(d).getDay()) && !(B.blocked || []).includes(d)) days.push(d); }
  const priceTxt = s => B.show_prices && s.price != null ? money(s.price, cur) : "";

  function head() {
    const initial = esc((B.name || "?").trim().charAt(0).toUpperCase());
    return `<div class="cover" ${B.cover_url ? `style="background-image:url('${esc(B.cover_url)}')"` : ""}></div>
      <div class="biz-head">${B.logo_url ? `<img class="logo" src="${esc(B.logo_url)}" alt="">` : `<div class="logo ph">${initial}</div>`}<div><h1>${esc(B.name)}</h1></div></div>
      <p class="sub" style="margin-top:10px">${esc(B.description || "")}${B.address ? `<br>${esc(B.address)} · <a href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent((B.name || "") + " " + B.address)}" target="_blank" rel="noopener">📍 Cómo llegar</a>` : ""}${B.phone ? ` · ${esc(B.phone)}` : ""}<br>Horario: ${B.open_time} a ${B.close_time}</p>`;
  }
  function gallery() {
    return B.gallery.length ? `<div class="card" style="margin-top:20px"><h2>Fotos</h2><div class="photos">${B.gallery.map(g => `<img src="${esc(g.photo_url)}" alt="${esc(g.caption || "")}" loading="lazy">`).join("")}</div></div>` : "";
  }
  function summary() {
    if (!P.svc) return `<aside class="card"><h3>Cómo reservar</h3><p class="sub">Elige un servicio, un profesional y un horario. Recibirás la confirmación al instante.</p></aside>`;
    const disc = P.cinfo && P.cinfo.valid ? Number(P.cinfo.discount) : 0;
    return `<aside class="card"><h3>Tu cita</h3><dl class="sum"><dt>Servicio</dt><dd>${esc(P.svc.name)}</dd><dt>Duración</dt><dd>${P.svc.duration_min} min</dd>
      ${P.svc.price != null && B.show_prices ? `<dt>Precio</dt><dd>${disc ? `<s>${money(P.svc.price, cur)}</s> ${money(P.svc.price - disc, cur)}` : money(P.svc.price, cur)}</dd>` : ""}
      ${P.staff ? `<dt>Con</dt><dd>${esc(P.staff.name)}</dd>` : ""}${P.date ? `<dt>Fecha</dt><dd>${fmtDate(P.date)}${P.time ? ", " + P.time : ""}</dd>` : ""}</dl></aside>`;
  }
  function body() {
    if (!B.available) return `<div class="card warn"><h2>Reservas no disponibles</h2><p>Este negocio no está recibiendo reservas por ahora. Contáctalo directamente${B.phone ? " al " + esc(B.phone) : ""}.</p></div>`;
    if (!B.services.length || !B.staff.length) return `<div class="card"><h2>Pronto abriremos reservas</h2><p class="sub">Este negocio todavía está configurando sus servicios.</p></div>`;
    if (P.done) {
      const a = P.done;
      const wa = `Hola, soy ${P.name}. Reservé en ${B.name}: ${a.service} con ${a.staff}, ${fmtDate(a.date)} a las ${a.time}.`;
      return `<div class="card ok"><h2>Cita agendada</h2><dl class="sum"><dt>Servicio</dt><dd>${esc(a.service)} (${a.duration} min)</dd><dt>Con</dt><dd>${esc(a.staff)}</dd>
        <dt>Cuándo</dt><dd>${fmtDate(a.date)}, ${a.time}</dd>${B.show_prices ? `<dt>Total</dt><dd>${money(a.price, cur)}${a.discount > 0 ? " (descuento " + money(a.discount, cur) + ")" : ""}</dd>` : ""}</dl>
        <p class="hint">Guarda estos datos. Si necesitas cambiar tu cita, avisa al negocio.</p>
        <div class="row">${B.phone ? `<a class="btn" target="_blank" rel="noopener" href="https://wa.me/${waNum(B.phone)}?text=${encodeURIComponent(wa)}">Avisar por WhatsApp</a>` : ""}<button class="btn ghost" id="again">Agendar otra cita</button></div></div>`;
    }
    const bar = `<div class="steps" aria-hidden="true">${[1, 2, 3, 4].map(i => `<span class="${i <= P.step ? "on" : ""}"></span>`).join("")}</div>`;
    let h = "";
    if (P.step === 1) {
      h = "<h2>1. Elige el servicio</h2>" + B.services.map((s, i) => `<button class="opt" data-svc="${i}" aria-pressed="${P.svc && P.svc.id === s.id}">
        ${s.photo_url ? `<img src="${esc(s.photo_url)}" alt="">` : '<span class="dot"></span>'}<span><b>${esc(s.name)}</b><small>${s.duration_min} min${s.description ? " · " + esc(s.description) : ""}</small></span><span class="price">${priceTxt(s)}</span></button>`).join("");
    } else if (P.step === 2) {
      h = "<h2>2. Elige con quién</h2>" + B.staff.map((s, i) => `<button class="opt" data-staff="${i}" aria-pressed="${P.staff && P.staff.id === s.id}">
        ${s.photo_url ? `<img src="${esc(s.photo_url)}" alt="">` : '<span class="dot"></span>'}<span><b>${esc(s.name)}</b></span><span></span></button>`).join("") +
        '<div class="row"><button class="btn ghost" data-back>Atrás</button></div>';
    } else if (P.step === 3) {
      const slots = P.loading ? '<p class="empty">Buscando horarios…</p>' : P.slots == null ? '<p class="empty">Selecciona un día para ver los horarios libres.</p>' :
        P.slots.length ? `<div class="slots">${P.slots.map(t => `<button class="slot" data-time="${t}" aria-pressed="${P.time === t}">${t}</button>`).join("")}</div>` :
        `<p class="empty">No quedan horarios ese día con ${esc(P.staff.name)}. Prueba otro día.</p>`;
      h = `<h2>3. Elige fecha y hora</h2><div class="days" role="group" aria-label="Días">${days.map(d => { const o = fromIso(d); return `<button class="day" data-date="${d}" aria-pressed="${P.date === d}"><small>${DIAS[o.getDay()]}</small><strong>${o.getDate()}</strong><small>${MESES[o.getMonth()]}</small></button>`; }).join("")}</div>${slots}
        <div class="row"><button class="btn ghost" data-back>Atrás</button><button class="btn" id="next" ${P.time ? "" : "disabled"}>Continuar</button></div>`;
    } else {
      h = `<h2>4. Tus datos</h2><label for="p-name">Nombre completo</label><input id="p-name" autocomplete="name" value="${esc(P.name)}">
        <label for="p-phone">Teléfono (WhatsApp)</label><input id="p-phone" type="tel" autocomplete="tel" value="${esc(P.phone)}" placeholder="55 1234 5678">
        ${B.promos ? `<label for="p-coupon">Cupón de descuento (opcional)</label><div class="row" style="margin-top:4px"><input id="p-coupon" value="${esc(P.coupon)}" style="flex:1;margin:0"><button type="button" class="btn ghost" id="apply">Aplicar</button></div>
        ${P.cinfo ? `<p class="${P.cinfo.valid ? "hint" : "err"}">${P.cinfo.valid ? "Cupón aplicado: ahorras " + money(P.cinfo.discount, cur) : "Cupón no válido o vencido."}</p>` : ""}` : ""}
        ${P.err ? `<p class="err" role="alert">${esc(P.err)}</p>` : ""}
        <div class="row"><button class="btn ghost" data-back>Atrás</button><button class="btn" id="book">Confirmar cita</button></div>`;
    }
    return `<div class="grid"><section class="card">${bar}${h}</section>${summary()}</div>`;
  }
  function draw() {
    app.innerHTML = head() + '<div style="margin-top:20px">' + body() + "</div>" + gallery();
    bind();
  }
  async function loadSlots() {
    P.loading = true; P.slots = null; P.time = null; draw();
    const q = await sb.rpc("get_available_slots", { p_business: B.id, p_staff: P.staff.id, p_service: P.svc.id, p_date: P.date });
    P.loading = false; P.slots = q.error ? [] : (q.data || []).map(x => hhmm(typeof x === "string" ? x : x.slot));
    draw();
  }
  function bind() {
    $$("[data-svc]").forEach(b => b.onclick = () => { P.svc = B.services[+b.dataset.svc]; P.date = null; P.time = null; P.slots = null; P.cinfo = null; P.step = P.staff && B.staff.length === 1 ? 3 : 2; draw(); });
    $$("[data-staff]").forEach(b => b.onclick = () => { P.staff = B.staff[+b.dataset.staff]; P.date = null; P.time = null; P.slots = null; P.step = 3; draw(); });
    $$("[data-date]").forEach(b => b.onclick = () => { P.date = b.dataset.date; loadSlots(); });
    $$("[data-time]").forEach(b => b.onclick = () => { P.time = b.dataset.time; draw(); });
    $$("[data-back]").forEach(b => b.onclick = () => { P.step = Math.max(1, P.step - (P.step === 3 && B.staff.length === 1 ? 2 : 1)); P.err = ""; draw(); });
    const nx = $("#next"); if (nx) nx.onclick = () => { P.step = 4; draw(); };
    const ag = $("#again"); if (ag) ag.onclick = () => { Object.assign(P, { step: 1, svc: null, staff: B.staff.length === 1 ? B.staff[0] : null, date: null, time: null, slots: null, cinfo: null, coupon: "", done: null, err: "" }); draw(); };
    const ap = $("#apply"); if (ap) ap.onclick = async () => {
      P.name = $("#p-name").value; P.phone = $("#p-phone").value; P.coupon = $("#p-coupon").value.trim();
      if (!P.coupon) { P.cinfo = null; draw(); return; }
      const q = await sb.rpc("preview_coupon", { p_business: B.id, p_service: P.svc.id, p_code: P.coupon });
      P.cinfo = q.data || { valid: false }; draw();
    };
    const bk = $("#book"); if (bk) bk.onclick = async () => {
      P.name = $("#p-name").value.trim(); P.phone = $("#p-phone").value.trim();
      const cp = $("#p-coupon"); if (cp) P.coupon = cp.value.trim();
      if (P.name.length < 3) { P.err = "Escribe tu nombre completo."; draw(); return; }
      if (digits(P.phone).length < 8) { P.err = "Escribe un teléfono válido, con al menos 8 dígitos."; draw(); return; }
      bk.disabled = true;
      const q = await sb.rpc("book_appointment", { p_business: B.id, p_service: P.svc.id, p_staff: P.staff.id, p_date: P.date, p_time: P.time, p_name: P.name, p_phone: P.phone, p_coupon: P.coupon || null });
      if (q.error) {
        P.err = msgOf(q.error);
        if (/horario/i.test(P.err)) { P.step = 3; await loadSlots(); return; }
        draw(); return;
      }
      P.done = q.data; P.err = ""; draw();
    };
  }
  draw();
}

/* ===================== Panel de administrador ===================== */
async function viewAdmin() {
  const u = await getUser();
  if (!u) { location.hash = "#/"; return; }
  await renderNav();
  if (!ISADMIN) { app.innerHTML = '<div class="card bad"><h2>Sin acceso</h2><p>Esta sección es solo para el administrador de la plataforma.</p></div>'; return; }
  const [l, p] = await Promise.all([sb.rpc("admin_list_businesses"), sb.from("plans").select("*").order("price_month")]);
  if (l.error) throw l.error;
  const list = l.data || [], plans = p.data || [];
  const price = id => { const x = plans.find(q => q.id === id); return x ? Number(x.price_month) : 0; };
  const now = Date.now();
  const mrr = list.filter(b => b.status === "active").reduce((s, b) => s + price(b.plan_id), 0);
  const soon = list.filter(b => b.status !== "suspended" && new Date(b.expires_at) - now < 7 * 864e5).length;
  const count = st => list.filter(b => b.status === st).length;
  app.innerHTML = `<h1>Administrador</h1><p class="sub">Controla quién usa la plataforma y hasta cuándo.</p>
    <div class="tiles"><div class="tile"><small>Negocios activos</small><strong>${count("active")}</strong></div>
      <div class="tile"><small>En prueba</small><strong>${count("trial")}</strong></div>
      <div class="tile"><small>Suspendidos</small><strong>${count("suspended")}</strong></div>
      <div class="tile"><small>Vencen en 7 días</small><strong>${soon}</strong></div>
      <div class="tile"><small>Ingreso mensual recurrente</small><strong>${money(mrr)}</strong></div></div>
    ${list.length ? list.map(b => {
      const exp = b.expires_at.slice(0, 10);
      return `<div class="card" data-biz="${b.id}"><div class="head"><div><h2>${esc(b.name)} <span class="pill ${esc(b.status)}">${esc(b.status)}</span></h2>
        <p class="sub">${esc(b.owner_email)} · ${b.appts_30d} citas en 30 días · <a href="#/n/${esc(b.slug)}" target="_blank" rel="noopener">ver página</a></p></div></div>
        <div class="two"><div><label>Estado</label><select data-f="status">${["trial", "active", "past_due", "suspended"].map(s => `<option ${s === b.status ? "selected" : ""}>${s}</option>`).join("")}</select></div>
        <div><label>Plan</label><select data-f="plan">${plans.map(x => `<option value="${esc(x.id)}" ${x.id === b.plan_id ? "selected" : ""}>${esc(x.name)} (${money(x.price_month)})</option>`).join("")}</select></div>
        <div><label>Vence el</label><input type="date" data-f="exp" value="${exp}"></div></div>
        <div class="row"><button class="btn sm" data-save>Guardar</button>
        <input type="number" data-f="amt" placeholder="Monto" value="${price(b.plan_id)}" style="width:110px;margin:0"><input type="number" data-f="days" value="30" style="width:80px;margin:0" aria-label="Días">
        <button class="btn ghost sm" data-pay>Registrar pago y extender</button></div></div>`;
    }).join("") : '<p class="empty">Todavía no hay negocios registrados.</p>'}`;
  $$("[data-biz]").forEach(card => {
    const id = card.dataset.biz, f = k => $('[data-f="' + k + '"]', card);
    $("[data-save]", card).onclick = async () => {
      const r = await sb.rpc("admin_update_business", { p_id: id, p_status: f("status").value, p_plan: f("plan").value, p_expires: new Date(f("exp").value + "T23:59:59").toISOString() });
      if (r.error) toast(msgOf(r.error), true); else { toast("Guardado"); viewAdmin(); }
    };
    $("[data-pay]", card).onclick = async () => {
      const r = await sb.rpc("admin_register_payment", { p_id: id, p_amount: Number(f("amt").value || 0), p_days: Number(f("days").value || 30), p_note: null });
      if (r.error) toast(msgOf(r.error), true); else { toast("Pago registrado"); viewAdmin(); }
    };
  });
}

route();
})();
