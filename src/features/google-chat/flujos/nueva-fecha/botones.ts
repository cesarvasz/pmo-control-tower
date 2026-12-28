// SOLO SERVIDOR. Bot de Google Chat · los botones de la tarjeta «Nueva fecha límite por aprobar» que le llega al Sponsor (o al Admin).
//  · Aprobar           resuelve al momento (con el comentario opcional de la tarjeta) y cambia la tarjeta por la resuelta (sin botones).
//  · Rechazar          abre un diálogo con el motivo (obligatorio; trae lo escrito en la tarjeta); al confirmar, resuelve y cierra. Las tarjetas se cambian después.
// Quién puede tocarlos lo decide la solicitud (sus aprobadores o un Admin de la app): tableros/datos/nueva-fecha.ts.

import { leerInputs } from "../../nucleo/eventos";
import { AvisoChat, type BotonesChat, type ContextoFlujo } from "../../nucleo/flujo";
import { abrirDialogo, actualizarDialogo, cerrarDialogo, reemplazarMensaje, type RespuestaChat } from "../../nucleo/respuestas";
import { ErrorTablero } from "@/features/tableros/datos/errores";
import { resolverSolicitud, solicitudResoluble, vistasDe } from "@/features/tableros/datos/nueva-fecha";
import { leerMotivoRechazo, MENSAJE_MOTIVO_RECHAZO } from "@/features/tableros/dominio/nueva-fecha";
import {
  ACCION_APROBAR, ACCION_CONFIRMAR_RECHAZO, ACCION_RECHAZAR, CAMPO_COMENTARIO, CAMPO_MOTIVO, dialogoRechazo, FLUJO_NUEVA_FECHA, mensajeDeTarjeta, PARAM_SOLICITUD,
  tarjetaResuelta,
} from "./tarjeta";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function atender(ctx: ContextoFlujo, accion: string): Promise<RespuestaChat> {
  const id = ctx.evento.commonEventObject?.parameters?.[PARAM_SOLICITUD] ?? "";
  if (!UUID_RE.test(id)) throw new AvisoChat("No encontré esa solicitud.");
  const quien = { email: ctx.usuario.email, nombre: ctx.usuario.nombre, uid: ctx.usuario.me?.uid ?? null, esAdmin: ctx.usuario.esAdmin };

  // Lo que escribió en la caja «Comentario (opcional)» de la tarjeta (llega con el clic del botón).
  const comentario = leerInputs(ctx.evento, [CAMPO_COMENTARIO])[CAMPO_COMENTARIO];

  if (accion === ACCION_APROBAR) {
    const s = await resolverSolicitud({ id, decision: "aprobar", comentario, quien, via: "chat" });
    const vista = (await vistasDe([s])).get(s.id)!;
    return reemplazarMensaje(mensajeDeTarjeta(`Aprobada: ${vista.proyecto} · ${vista.elemento}`, tarjetaResuelta(vista, { estado: "aprobada", por: quien.nombre, comentario: s.comentario })));
  }

  if (accion === ACCION_RECHAZAR || accion === ACCION_CONFIRMAR_RECHAZO) {
    const s = await solicitudResoluble(id, quien);
    const vista = (await vistasDe([s])).get(s.id)!;
    const resumen = `${vista.proyecto} · ${vista.elemento}: nueva fecha límite ${vista.fecha}, pedida por ${vista.solicitante}.`;
    // Si ya escribió algo en la tarjeta, el diálogo lo trae como motivo (no tiene que escribirlo dos veces).
    if (accion === ACCION_RECHAZAR) return abrirDialogo(dialogoRechazo({ url: ctx.url, solicitudId: id, resumen, motivo: comentario }));
    const motivo = leerInputs(ctx.evento, [CAMPO_MOTIVO])[CAMPO_MOTIVO];
    if (!leerMotivoRechazo(motivo)) return actualizarDialogo(dialogoRechazo({ url: ctx.url, solicitudId: id, resumen, motivo, errores: [MENSAJE_MOTIVO_RECHAZO] }));
    await resolverSolicitud({ id, decision: "rechazar", motivo, quien, via: "chat" });
    return cerrarDialogo("Rechazaste la nueva fecha. El PM recibe tu motivo.");
  }

  throw new AvisoChat("No conozco ese botón.");
}

export const botonesNuevaFecha: BotonesChat = {
  clave: FLUJO_NUEVA_FECHA,
  async enviar(ctx, accion) {
    try {
      return await atender(ctx, accion);
    } catch (err) {
      // Ya resuelta, sin permiso, el elemento ya no existe…: se le dice tal cual a quien tocó el botón.
      if (err instanceof ErrorTablero) throw new AvisoChat(err.message);
      throw err;
    }
  },
};
