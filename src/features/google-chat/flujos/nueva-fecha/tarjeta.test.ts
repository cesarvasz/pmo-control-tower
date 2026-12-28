import { describe, expect, it } from "vitest";
import {
  ACCION_APROBAR, ACCION_CONFIRMAR_RECHAZO, ACCION_RECHAZAR, avisoAlSolicitante, CAMPO_COMENTARIO, dialogoRechazo, mensajeDeTarjeta, tarjetaResuelta, tarjetaSolicitud,
  textoParaBitacora, textoSolicitud, type DatosTarjetaFecha,
} from "./tarjeta";
import { contactoDeEvento } from "../../nucleo/contactos";
import { esMensajeDirectoConBot } from "../../nucleo/eventos";

const URL_BOT = "https://ejemplo.com/api/google-chat";
const d: DatosTarjetaFecha = {
  solicitudId: "11111111-2222-3333-4444-555555555555", proyecto: "PM-024 · Test", elemento: "Entregable 1 › Kick Off",
  fecha: "15/02/2027", fechaAnterior: null, fechaLimite: "31/01/2027", razon: "El proveedor <tarde> & sin ambiente", responsable: "Luis Pérez",
  solicitante: "Ana López", sinSponsor: false, enlace: "https://ejemplo.com/aprobaciones",
};
const json = (x: unknown) => JSON.stringify(x);

describe("tarjeta de New Limit Date por aprobar", () => {
  it("trae los datos (escapados), Aprobar / Rechazar con el id de la solicitud y el enlace a la app", () => {
    const t = json(tarjetaSolicitud(d, URL_BOT));
    expect(t).toContain("Nueva fecha límite por aprobar");
    expect(t).toContain("PM-024 · Test");
    expect(t).toContain("15/02/2027");
    expect(t).toContain("31/01/2027 (Limit Date)");
    expect(t).toContain("El proveedor &lt;tarde&gt; &amp; sin ambiente");
    expect(t).toContain(`"value":"${ACCION_APROBAR}"`);
    expect(t).toContain(`"value":"${ACCION_RECHAZAR}"`);
    expect(t).toContain("OPEN_DIALOG"); // Rechazar abre el diálogo del motivo
    expect(t).toContain(`"value":"${d.solicitudId}"`);
    expect(t).toContain("https://ejemplo.com/aprobaciones");
  });

  it("trae la caja «Comentario (opcional)» y, aprobada con comentario, se lo muestra al PM", () => {
    const t = tarjetaSolicitud(d, URL_BOT);
    expect(json(t)).toContain(`"name":"${CAMPO_COMENTARIO}"`);
    expect(json(t)).toContain("Comentario (opcional)");
    const r = { estado: "aprobada" as const, por: "Patricia López", comentario: "Ok, pero que no se repita" };
    expect(json(tarjetaResuelta(d, r))).toContain("Comentario: Ok, pero que no se repita");
    expect(avisoAlSolicitante(d, r).text).toContain("Comentario: Ok, pero que no se repita");
    expect(avisoAlSolicitante(d, { estado: "aprobada", por: "Patricia López" }).text).not.toContain("Comentario");
  });

  it("texto de la bitácora: aprobada (con y sin comentario) y rechazada", () => {
    const ap = textoParaBitacora(d, { estado: "aprobada", por: "Patricia López", comentario: "Ok" });
    expect(ap.split("\n")).toEqual([
      "✅ Nueva fecha límite aprobada: 15/02/2027 · antes: 31/01/2027 (Limit Date)",
      "Pedida por: Ana López",
      "Razón: El proveedor <tarde> & sin ambiente",
      "Responsable del atraso: Luis Pérez",
      "Comentario: Ok",
    ]);
    expect(textoParaBitacora(d, { estado: "aprobada", por: "P" })).not.toContain("Comentario");
    const re = textoParaBitacora({ ...d, fechaAnterior: "01/02/2027" }, { estado: "rechazada", por: "P", motivo: "No hay presupuesto" });
    expect(re.split("\n")[0]).toBe("✖ Nueva fecha límite rechazada: 15/02/2027 · se mantiene: 01/02/2027 (New Limit Date)");
    expect(re).toContain("Motivo del rechazo: No hay presupuesto");
  });

  it("recordatorio y proyecto sin Sponsor", () => {
    const t = json(tarjetaSolicitud({ ...d, sinSponsor: true, fechaAnterior: "01/02/2027" }, URL_BOT, true));
    expect(t).toContain("Sigue pendiente");
    expect(t).toContain("como Admin");
    expect(t).toContain("01/02/2027 (New Limit Date vigente)");
    expect(textoSolicitud(d, true)).toBe("⏰ Sigue pendiente: PM-024 · Test · Entregable 1 › Kick Off");
  });

  it("resuelta: sin botones de decisión, con cómo quedó", () => {
    const aprobada = json(tarjetaResuelta(d, { estado: "aprobada", por: "Marta" }));
    expect(aprobada).toContain("Aprobada por Marta");
    expect(aprobada).not.toContain(ACCION_APROBAR);
    expect(json(tarjetaResuelta(d, { estado: "rechazada", por: "Marta", motivo: "Sin plan" }))).toContain("Motivo: Sin plan");
    expect(json(tarjetaResuelta(d, { estado: "cancelada", por: "Ana" }))).toContain("Ana la canceló");
  });

  it("diálogo del rechazo: el motivo, sus errores y confirmar", () => {
    const t = json(dialogoRechazo({ url: URL_BOT, solicitudId: d.solicitudId, resumen: "PM-024", motivo: "no", errores: ["Escribe el motivo"] }));
    expect(t).toContain('"name":"motivo"');
    expect(t).toContain("Escribe el motivo");
    expect(t).toContain(`"value":"${ACCION_CONFIRMAR_RECHAZO}"`);
    expect(t).toContain('"value":"cancelar"');
  });

  it("mensaje para la Chat API y aviso al PM", () => {
    expect(mensajeDeTarjeta("hola", { sections: [] })).toEqual({ text: "hola", cardsV2: [{ cardId: "nueva-fecha", card: { sections: [] } }] });
    expect(avisoAlSolicitante(d, { estado: "rechazada", por: "Marta", motivo: "Sin plan" }).text).toBe(
      "✖ Marta rechazó la nueva fecha límite (15/02/2027) de PM-024 · Test · Entregable 1 › Kick Off. Motivo: Sin plan",
    );
    expect(avisoAlSolicitante(d, { estado: "aprobada", por: "Marta" }).text).toContain("✅ Marta aprobó");
  });
});

describe("contactos del bot", () => {
  it("guarda el id de Chat y el mensaje directo de quien escribe", () => {
    expect(contactoDeEvento({
      chat: { user: { name: "users/123", email: "Ana@C807.com" }, messagePayload: { space: { name: "spaces/DM1", singleUserBotDm: true } } },
    })).toEqual({ email: "ana@c807.com", usuario: "users/123", espacioDm: "spaces/DM1" });
  });

  it("en un espacio compartido solo guarda el id (el mensaje directo se busca después)", () => {
    expect(contactoDeEvento({
      chat: { user: { name: "users/123", email: "ana@c807.com" }, buttonClickedPayload: { space: { name: "spaces/SALA", spaceType: "SPACE" } } },
    })).toEqual({ email: "ana@c807.com", usuario: "users/123", espacioDm: null });
  });

  it("sin correo o sin nada útil: nada", () => {
    expect(contactoDeEvento({ chat: { user: { name: "users/123" } } })).toBeNull();
    expect(contactoDeEvento({ chat: { user: { email: "ana@c807.com" } } })).toBeNull();
  });

  it("¿mensaje directo con el bot?", () => {
    expect(esMensajeDirectoConBot({ name: "spaces/A", singleUserBotDm: true })).toBe(true);
    expect(esMensajeDirectoConBot({ name: "spaces/A", singleUserBotDm: false, spaceType: "DIRECT_MESSAGE" })).toBe(false);
    expect(esMensajeDirectoConBot({ name: "spaces/A", spaceType: "DIRECT_MESSAGE" })).toBe(true);
    expect(esMensajeDirectoConBot({ name: "spaces/A", type: "DM" })).toBe(true);
    expect(esMensajeDirectoConBot({ name: "spaces/A", spaceType: "SPACE" })).toBe(false);
    expect(esMensajeDirectoConBot(null)).toBe(false);
  });
});
