// src/lib/avisosPush.ts
// Avisos push (fase 5 de la app móvil) — la parte PURA: qué dice cada aviso y a quién le toca. El envío (web-push y la tabla
// push_suscripciones) está en lib/push.ts, solo servidor. Los eventos los eligió el usuario (2026-12-16):
//  · Nueva fecha por aprobar  → a cada aprobador de la New Limit Date (Sponsors del proyecto; sin Sponsor, los Admins).
//  · Respuesta a mi solicitud → a quien la pidió, cuando se aprueba o se rechaza.
//  · Turno en Reunión Diaria  → por la mañana (cron de lunes a viernes 7:30), a quien le toca informar ese día.

import { isHoliday } from "@/lib/holidays";
import { mondayOfWeek, ymd } from "@/lib/business";
import { asignacionDeSemana } from "@/lib/buenasNoticias";
import { quienInforma } from "@/lib/reunionDiaria";

export interface AvisoPush {
  titulo: string;
  cuerpo: string;
  /** Ruta de la app que abre el aviso al tocarlo. */
  url: string;
  /** Avisos con la misma etiqueta se reemplazan en el teléfono en vez de amontonarse. */
  etiqueta: string;
}

/** Lo que el aviso necesita de una solicitud de New Limit Date (sale de la vista de la tarjeta de Chat). */
export interface DatosAvisoFecha {
  solicitudId: string;
  proyecto: string;
  elemento: string;
  fecha: string;
  solicitante: string;
  /** El tablero del proyecto: la respuesta lo abre al tocarla. */
  tableroId?: string;
}

export function avisoNuevaFechaPorAprobar(d: DatosAvisoFecha): AvisoPush {
  return {
    titulo: "Nueva fecha por aprobar",
    cuerpo: `${d.solicitante} pide mover ${d.proyecto} · ${d.elemento} al ${d.fecha}.`,
    url: "/aprobaciones",
    etiqueta: `nueva-fecha-${d.solicitudId}`,
  };
}

export type RespuestaFecha = { estado: "aprobada"; por: string; comentario?: string | null } | { estado: "rechazada"; por: string; motivo: string };

export function avisoRespuestaNuevaFecha(d: DatosAvisoFecha, r: RespuestaFecha): AvisoPush {
  const url = d.tableroId ? `/tableros?abrir=${d.tableroId}` : "/tableros";
  return r.estado === "aprobada"
    ? {
      titulo: "Nueva fecha aprobada",
      cuerpo: `${r.por} aprobó ${d.fecha} para ${d.proyecto} · ${d.elemento}.${r.comentario ? ` Comentario: ${r.comentario}` : ""}`,
      url,
      etiqueta: `nueva-fecha-${d.solicitudId}`,
    }
    : {
      titulo: "Nueva fecha rechazada",
      cuerpo: `${r.por} rechazó ${d.fecha} para ${d.proyecto} · ${d.elemento}. Motivo: ${r.motivo}`,
      url,
      etiqueta: `nueva-fecha-${d.solicitudId}`,
    };
}

export function avisoTurnoReunion(fecha: string, cubreA: string): AvisoPush {
  return {
    titulo: "Hoy te toca la Reunión Diaria",
    cuerpo: cubreA ? `Informas hoy cubriendo a ${cubreA}.` : "Hoy informas tú en la Reunión Diaria.",
    url: "/reunion-diaria",
    etiqueta: `reunion-${fecha}`,
  };
}

/**
 * Quién informa en la Reunión Diaria el día `dia` — la misma regla que la página (/reunion-diaria): quien tiene la semana en
 * la rotación de Buenas noticias (con su suplente) o el backup de ese día. Fin de semana o asueto: null (no hay reunión).
 */
export function informaElDia(
  dia: Date, suplentes: Record<string, string>, backups: Record<string, string>,
): { fecha: string; nombre: string; cubreA: string } | null {
  if (dia.getDay() === 0 || dia.getDay() === 6 || isHoliday(dia)) return null;
  const fecha = ymd(dia);
  const titular = asignacionDeSemana(mondayOfWeek(dia), suplentes).asignado;
  const { nombre, cubreA } = quienInforma(titular, backups[fecha] ?? "");
  return nombre ? { fecha, nombre, cubreA } : null;
}

const clave = (n: string) => n.normalize("NFD").replace(/[̀-ͯ]/g, "").trim().toLowerCase().replace(/\s+/g, " ");

/** Los correos (en minúsculas) de las personas activas del Directorio con ese nombre, sin importar tildes ni mayúsculas. */
export function correosDeNombre(nombre: string, personas: { nombre: string; email: string | null; activo: boolean }[]): string[] {
  const buscado = clave(nombre);
  if (!buscado) return [];
  return [...new Set(personas.filter((p) => p.activo && p.email && clave(p.nombre) === buscado).map((p) => p.email!.trim().toLowerCase()))];
}
