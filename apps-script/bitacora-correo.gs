/**
 * Correo a la bitácora de Iniciativas — PMO Control Tower
 * ---------------------------------------------------------------------------
 * Como el «email del item» de Monday: cada iniciativa tiene su dirección, que es ESTA cuenta con «+»:
 *     pmo+in-120.k7f3q2@c807.com      (la app la muestra en la bitácora de cada iniciativa, con botón «Copiar»)
 * Gmail entrega esos correos en esta misma cuenta. Este script revisa cada minuto los correos nuevos y, a los que van a
 * una dirección de bitácora (en Para, CC o CCO), se los pasa a la app: la app crea la entrada en la bitácora a nombre de
 * quien lo mandó (solo remitentes @c807.com) y este script sube los adjuntos directo a Storage.
 *
 * Instalación: ver bitacora-correo-README.md. En resumen, EN LA CUENTA QUE RECIBE (la de BITACORA_CORREO en Vercel):
 *   1. Propiedades del script: APP_URL (https://pmo-control-tower.vercel.app) y APP_SECRET (= BITACORA_CORREO_SECRET).
 *   2. Ejecutar instalar() una vez (pide permisos de Gmail y crea el disparador de cada minuto).
 *
 * Los correos que procesa quedan con la etiqueta «Bitácora app». Si la app no responde, se reintenta al minuto
 * siguiente (la app no duplica: reconoce el Message-ID).
 * ---------------------------------------------------------------------------
 */

var ETIQUETA = "Bitácora app";
var MARGEN_SEG = 5 * 60;           // se revisa desde 5 min antes de la última revisión (por si Gmail tardó en indexar)
var MAX_ATRAS_SEG = 2 * 24 * 3600; // nunca más de 2 días hacia atrás
var MAX_HILOS = 100;
var MAX_FALLOS = 10;               // intentos por correo antes de saltarlo

// ── Disparador ───────────────────────────────────────────────────────────────

/** Ejecutar UNA vez a mano: pide los permisos y crea el disparador de cada minuto (borra los anteriores de este script). */
function instalar() {
  prop_("APP_URL"); prop_("APP_SECRET"); // que estén antes de encenderlo
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === "revisarCorreos") ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger("revisarCorreos").timeBased().everyMinutes(1).create();
  PropertiesService.getScriptProperties().setProperty("ULTIMA_REVISION", String(ahoraSeg_() - 10 * 60));
  Logger.log("Listo: revisa cada minuto los correos a " + base_().local + "+…@" + base_().dominio);
}

/** Apagarlo (quita el disparador). */
function desinstalar() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === "revisarCorreos") ScriptApp.deleteTrigger(t);
  });
  Logger.log("Disparador quitado.");
}

// ── Lo que corre cada minuto ────────────────────────────────────────────────

function revisarCorreos() {
  var candado = LockService.getScriptLock();
  if (!candado.tryLock(1000)) return; // la vuelta anterior sigue corriendo
  try {
    var props = PropertiesService.getScriptProperties();
    var inicio = ahoraSeg_();
    var ultima = Number(props.getProperty("ULTIMA_REVISION")) || inicio - 10 * 60;
    var desde = Math.max(ultima - MARGEN_SEG, inicio - MAX_ATRAS_SEG);
    var etiqueta = GmailApp.getUserLabelByName(ETIQUETA) || GmailApp.createLabel(ETIQUETA);
    var b = base_();
    // after: con segundos Unix. Gmail excluye spam y papelera.
    var hilos = GmailApp.search("after:" + desde, 0, MAX_HILOS);
    for (var i = 0; i < hilos.length; i++) {
      var mensajes = hilos[i].getMessages();
      var alguno = false;
      for (var j = 0; j < mensajes.length; j++) {
        var m = mensajes[j];
        if (m.getDate().getTime() / 1000 < desde) continue;
        var para = direccionesDeBitacora_(m, b);
        if (!para.length) continue;
        try {
          pasarALaApp_(m, para);
          alguno = true;
        } catch (e) {
          // Se reintenta al minuto siguiente (no se avanza ULTIMA_REVISION)… salvo que ese correo ya haya fallado muchas
          // veces: entonces se salta para no trabar a los demás (queda en el registro de ejecuciones).
          if (fallo_(props, m.getId()) < MAX_FALLOS) throw e;
          Logger.log("Se salta «" + m.getSubject() + "» tras " + MAX_FALLOS + " intentos: " + e);
        }
      }
      if (alguno) hilos[i].addLabel(etiqueta);
    }
    props.setProperty("ULTIMA_REVISION", String(inicio));
  } finally {
    candado.releaseLock();
  }
}

// ── Detalle ─────────────────────────────────────────────────────────────────

function ahoraSeg_() { return Math.floor(Date.now() / 1000); }

/** Cuenta un fallo de ese correo y devuelve cuántos lleva (se guardan los de los últimos días, nada más). */
function fallo_(props, id) {
  var fallos = JSON.parse(props.getProperty("FALLOS") || "{}");
  fallos[id] = (fallos[id] || 0) + 1;
  var ids = Object.keys(fallos);
  if (ids.length > 200) ids.slice(0, ids.length - 200).forEach(function (k) { delete fallos[k]; });
  props.setProperty("FALLOS", JSON.stringify(fallos));
  return fallos[id];
}

function prop_(k) {
  var v = PropertiesService.getScriptProperties().getProperty(k);
  if (!v) throw new Error("Falta la Script Property: " + k);
  return v;
}

/** La cuenta que corre el script: sus direcciones de bitácora son local+…@dominio. */
function base_() {
  var correo = Session.getEffectiveUser().getEmail().toLowerCase();
  var p = correo.split("@");
  return { local: p[0], dominio: p[1] };
}

/** Las direcciones «local+algo@dominio» de esta cuenta a las que llegó el mensaje (Para, CC y Delivered-To = CCO). */
function direccionesDeBitacora_(m, b) {
  var texto = [m.getTo(), m.getCc(), m.getHeader("Delivered-To")].join(",");
  var encontradas = texto.match(/[^\s<>,;:"'()\[\]]+@[^\s<>,;:"'()\[\]]+/g) || [];
  var out = [];
  encontradas.forEach(function (d) {
    d = d.toLowerCase();
    var p = d.split("@");
    if (p[1] === b.dominio && p[0].indexOf(b.local + "+") === 0 && out.indexOf(d) < 0) out.push(d);
  });
  return out;
}

/** Remitente «Ana López <ana@c807.com>» → { email, nombre }. */
function remitente_(m) {
  var de = m.getFrom();
  var correo = (de.match(/<([^>]+)>/) || [null, de])[1].trim();
  var nombre = de.replace(/<[^>]*>/, "").replace(/"/g, "").trim();
  return { email: correo, nombre: nombre === correo ? "" : nombre };
}

function llamarApp_(cuerpo) {
  var r = UrlFetchApp.fetch(prop_("APP_URL").replace(/\/+$/, "") + "/api/bitacora-correo", {
    method: "post", contentType: "application/json", muteHttpExceptions: true,
    headers: { Authorization: "Bearer " + prop_("APP_SECRET") },
    payload: JSON.stringify(cuerpo),
  });
  if (r.getResponseCode() !== 200) throw new Error("La app respondió " + r.getResponseCode() + ": " + r.getContentText().slice(0, 300));
  return JSON.parse(r.getContentText());
}

function pasarALaApp_(m, para) {
  var adjuntos = m.getAttachments({ includeInlineImages: false, includeAttachments: true });
  var r = llamarApp_({
    op: "recibir",
    mensajeId: m.getHeader("Message-ID") || ("gmail:" + m.getId()),
    de: remitente_(m),
    para: para,
    asunto: m.getSubject() || "",
    texto: (m.getPlainBody() || "").slice(0, 50000),
    adjuntos: adjuntos.map(function (a, i) {
      return { indice: i, nombre: a.getName(), tipoMime: a.getContentType(), tamano: a.getSize() };
    }),
  });
  var confirmar = [];
  (r.resultados || []).forEach(function (res) {
    if (res.estado === "ignorado") Logger.log("Ignorado (" + res.direccion + "): " + res.motivo);
    (res.subidas || []).forEach(function (s) {
      var a = adjuntos[s.indice];
      if (!a) return;
      // PUT directo a la URL firmada de Storage (sin pasar por Vercel). 400 = ya estaba subido de un intento anterior.
      var up = UrlFetchApp.fetch(s.url, { method: "put", contentType: a.getContentType() || "application/octet-stream", payload: a.getBytes(), muteHttpExceptions: true });
      if (up.getResponseCode() === 200 || up.getResponseCode() === 400) confirmar.push(s.archivoId);
      else Logger.log("No se pudo subir «" + a.getName() + "»: " + up.getResponseCode());
    });
  });
  if (confirmar.length) llamarApp_({ op: "confirmar", archivoIds: confirmar });
}

/** Para probar a mano: muestra qué correos de la última hora irían a la app (no manda nada). */
function probar() {
  var b = base_();
  var hilos = GmailApp.search("after:" + (ahoraSeg_() - 3600), 0, 50);
  hilos.forEach(function (h) {
    h.getMessages().forEach(function (m) {
      var para = direccionesDeBitacora_(m, b);
      if (para.length) Logger.log(m.getDate() + " · " + m.getFrom() + " · " + m.getSubject() + " → " + para.join(", "));
    });
  });
  Logger.log("Cuenta: " + b.local + "@" + b.dominio + " · APP_URL: " + (PropertiesService.getScriptProperties().getProperty("APP_URL") || "(falta)"));
}
