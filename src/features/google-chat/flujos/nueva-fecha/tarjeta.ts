// Bot de Google Chat · New Limit Date por aprobar (pedido 2026-12-11). Lógica PURA: las tarjetas.
//  · tarjetaSolicitud   lo que le llega al Sponsor (o al Admin): proyecto, elemento, fechas, razón, responsable, quién la pide y los botones
//                       «Aprobar» / «Rechazar» (abre un diálogo con el motivo) / «Abrir en la app».
//  · tarjetaResuelta    la misma tarjeta, ya sin botones de decisión, con cómo quedó (aprobada, rechazada con su motivo, cancelada).
//  · dialogoRechazo     el diálogo del motivo del rechazo (obligatorio: el PM lo recibe).
//  · avisoAlSolicitante el mensaje al PM cuando el Sponsor resuelve.

import { botonBot, botonEnlace, escapar, widgetErrores, type Tarjeta, type Widget } from "../../nucleo/respuestas";
import type { MensajeBot } from "../../nucleo/chat-api";

export const FLUJO_NUEVA_FECHA = "nueva-fecha";
export const ACCION_APROBAR = "aprobar";
export const ACCION_RECHAZAR = "rechazar";
export const ACCION_CONFIRMAR_RECHAZO = "rechazar_confirmar";
export const PARAM_SOLICITUD = "solicitud";
export const CAMPO_MOTIVO = "motivo";
/** Caja de la tarjeta (2026-12-28): comentario opcional al aprobar; si se rechaza, pasa como motivo al diálogo. */
export const CAMPO_COMENTARIO = "comentario";
const CARD_ID = "nueva-fecha";

/** Lo que se muestra de una solicitud (fechas ya como texto). */
export interface DatosTarjetaFecha {
  solicitudId: string;
  /** «PM-024 · Test Plantilla Clase A». */
  proyecto: string;
  /** «Entregable 1 › Kick Off» (con su elemento si es subelemento). */
  elemento: string;
  fecha: string;
  /** New Limit Date vigente al pedirla (null = no tenía). */
  fechaAnterior: string | null;
  /** Limit Date original del elemento. */
  fechaLimite: string | null;
  razon: string;
  responsable: string;
  solicitante: string;
  /** El proyecto no tiene Sponsor: le llega a un Admin. */
  sinSponsor: boolean;
  /** Enlace a la página de aprobaciones de la app. */
  enlace: string;
}

export type Resolucion =
  | { estado: "aprobada"; por: string; comentario?: string | null }
  | { estado: "rechazada"; por: string; motivo: string }
  | { estado: "cancelada"; por: string };

const fila = (etiqueta: string, texto: string): Widget => ({ decoratedText: { topLabel: etiqueta, text: escapar(texto), wrapText: true } });

function datos(d: DatosTarjetaFecha): Widget[] {
  return [
    fila("Elemento", d.elemento),
    fila("Nueva fecha límite pedida", d.fecha),
    fila("Fecha que cambia", d.fechaAnterior ? `${d.fechaAnterior} (New Limit Date vigente)` : d.fechaLimite ? `${d.fechaLimite} (Limit Date)` : "Sin fecha límite"),
    fila("Razón", d.razon),
    fila("Responsable del atraso", d.responsable),
    fila("Pedida por", d.solicitante),
  ];
}

const cabecera = (d: DatosTarjetaFecha, titulo: string) => ({ title: titulo, subtitle: d.proyecto });

/** La tarjeta para aprobar o rechazar. `recordatorio` = el aviso diario mientras sigue pendiente. */
export function tarjetaSolicitud(d: DatosTarjetaFecha, url: string, recordatorio = false): Tarjeta {
  const p = { [PARAM_SOLICITUD]: d.solicitudId };
  const nota = d.sinSponsor
    ? "Este proyecto no tiene Sponsor: como Admin, puedes aprobarla o rechazarla."
    : "La fecha solo entra en vigor si la apruebas. Si la rechazas, dinos por qué: el PM lo recibe.";
  return {
    header: cabecera(d, recordatorio ? "⏰ Sigue pendiente: nueva fecha límite" : "📅 Nueva fecha límite por aprobar"),
    sections: [
      { widgets: [...datos(d), { textParagraph: { text: `<i>${escapar(nota)}</i>` } }] },
      { widgets: [
        { textInput: { name: CAMPO_COMENTARIO, label: "Comentario (opcional)", type: "MULTIPLE_LINE", hintText: "El PM lo recibe con tu respuesta" } },
        { buttonList: { buttons: [
        botonBot({ url, flujo: FLUJO_NUEVA_FECHA, accion: ACCION_APROBAR, texto: "✅ Aprobar", parametros: p }),
        botonBot({ url, flujo: FLUJO_NUEVA_FECHA, accion: ACCION_RECHAZAR, texto: "Rechazar", dialogo: true, secundario: true, parametros: p }),
        botonEnlace("Abrir en la app", d.enlace),
        ] } },
      ] },
    ],
  };
}

const TITULO_RESUELTA: Record<Resolucion["estado"], string> = {
  aprobada: "✅ Nueva fecha límite aprobada",
  rechazada: "✖ Nueva fecha límite rechazada",
  cancelada: "Solicitud de nueva fecha cancelada",
};

function lineaResolucion(r: Resolucion): string {
  if (r.estado === "aprobada") return `Aprobada por ${r.por}. Ya es la New Limit Date del elemento.${r.comentario ? ` Comentario: ${r.comentario}` : ""}`;
  if (r.estado === "rechazada") return `Rechazada por ${r.por}. Motivo: ${r.motivo}`;
  return `${r.por} la canceló (pidió otra fecha o ya no hace falta).`;
}

/** La tarjeta ya resuelta (sin Aprobar/Rechazar). */
export function tarjetaResuelta(d: DatosTarjetaFecha, r: Resolucion): Tarjeta {
  return {
    header: cabecera(d, TITULO_RESUELTA[r.estado]),
    sections: [
      { widgets: [{ textParagraph: { text: `<b>${escapar(lineaResolucion(r))}</b>` } }, ...datos(d)] },
      { widgets: [{ buttonList: { buttons: [botonEnlace("Abrir en la app", d.enlace)] } }] },
    ],
  };
}

/** El diálogo del motivo del rechazo. */
export function dialogoRechazo(o: { url: string; solicitudId: string; resumen: string; motivo?: string; errores?: string[] }): Tarjeta {
  const p = { [PARAM_SOLICITUD]: o.solicitudId };
  return {
    sections: [
      {
        header: "Rechazar la nueva fecha límite",
        widgets: [
          ...(o.errores?.length ? [widgetErrores(o.errores)] : []),
          { textParagraph: { text: escapar(o.resumen) } },
          { textInput: { name: CAMPO_MOTIVO, label: "Motivo del rechazo *", type: "MULTIPLE_LINE", value: o.motivo ?? "", hintText: "El PM lo recibe con el rechazo" } },
        ],
      },
      { widgets: [{ buttonList: { buttons: [
        botonBot({ url: o.url, flujo: FLUJO_NUEVA_FECHA, accion: ACCION_CONFIRMAR_RECHAZO, texto: "Rechazar", parametros: p }),
        botonBot({ url: o.url, flujo: FLUJO_NUEVA_FECHA, accion: "cancelar", texto: "Cancelar", secundario: true }),
      ] } }] },
    ],
  };
}

/** El mensaje (texto de la notificación + tarjeta) para mandarlo o cambiarlo con la Chat API. */
export function mensajeDeTarjeta(texto: string, tarjeta: Tarjeta): MensajeBot {
  return { text: texto, cardsV2: [{ cardId: CARD_ID, card: tarjeta }] };
}

/** Texto de la notificación de una solicitud. */
export const textoSolicitud = (d: Pick<DatosTarjetaFecha, "proyecto" | "elemento">, recordatorio = false) =>
  `${recordatorio ? "⏰ Sigue pendiente" : "📅 Nueva fecha límite por aprobar"}: ${d.proyecto} · ${d.elemento}`;

/** La entrada que queda en la bitácora del elemento cuando se resuelve (pedido 2026-12-28: «cada aprobación debería estar en bitácora»).
 *  Va a nombre de quien la resolvió; se anotan también los rechazos (con su motivo). */
export function textoParaBitacora(d: DatosTarjetaFecha, r: Exclude<Resolucion, { estado: "cancelada" }>): string {
  const antes = d.fechaAnterior ? `${d.fechaAnterior} (New Limit Date)` : d.fechaLimite ? `${d.fechaLimite} (Limit Date)` : null;
  const titulo = r.estado === "aprobada"
    ? `✅ Nueva fecha límite aprobada: ${d.fecha}${antes ? ` · antes: ${antes}` : ""}`
    : `✖ Nueva fecha límite rechazada: ${d.fecha}${antes ? ` · se mantiene: ${antes}` : ""}`;
  return [
    titulo,
    `Pedida por: ${d.solicitante}`,
    `Razón: ${d.razon}`,
    `Responsable del atraso: ${d.responsable}`,
    r.estado === "aprobada" ? (r.comentario ? `Comentario: ${r.comentario}` : null) : `Motivo del rechazo: ${r.motivo}`,
  ].filter((x): x is string => !!x).join("\n");
}

/** El aviso al PM cuando su solicitud se resuelve. */
export function avisoAlSolicitante(d: DatosTarjetaFecha, r: Exclude<Resolucion, { estado: "cancelada" }>): MensajeBot {
  const texto = r.estado === "aprobada"
    ? `✅ ${r.por} aprobó la nueva fecha límite (${d.fecha}) de ${d.proyecto} · ${d.elemento}.${r.comentario ? ` Comentario: ${r.comentario}` : ""}`
    : `✖ ${r.por} rechazó la nueva fecha límite (${d.fecha}) de ${d.proyecto} · ${d.elemento}. Motivo: ${r.motivo}`;
  return mensajeDeTarjeta(texto, tarjetaResuelta(d, r));
}
