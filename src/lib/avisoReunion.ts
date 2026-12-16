// src/lib/avisoReunion.ts
// SOLO SERVIDOR. Aviso push de la mañana a quien le toca informar en la Reunión Diaria (fase 5 de la app móvil). Lo corre el cron
// de lunes a viernes 9:00 Guatemala (/api/cron/recordatorios-nueva-fecha). Quién informa: la misma regla que la página
// (lib/avisosPush.ts → informaElDia); su correo sale del Directorio por el nombre. Fin de semana o asueto: no hay aviso.

import { getSupabaseAdmin, leerFilas } from "@/lib/supabase-admin";
import { getBuenasNoticiasSuplentes, getReunionBackups } from "@/lib/store";
import { avisoTurnoReunion, correosDeNombre, informaElDia } from "@/lib/avisosPush";
import { avisarA } from "@/lib/push";

/** Hoy en Guatemala, como fecha local a medianoche (el servidor de Vercel corre en UTC). */
export function hoyEnGuatemala(ahora = new Date()): Date {
  const [y, m, d] = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Guatemala", year: "numeric", month: "2-digit", day: "2-digit" })
    .format(ahora).split("-").map(Number);
  return new Date(y, m - 1, d);
}

export async function avisarTurnoReunion(ahora = new Date()): Promise<{ informa: string | null; dispositivos: number }> {
  const dia = hoyEnGuatemala(ahora);
  const [suplentes, personas] = await Promise.all([
    getBuenasNoticiasSuplentes(),
    leerFilas(getSupabaseAdmin().from("personas").select("nombre, email, activo")),
  ]);
  const fechaHoy = `${dia.getFullYear()}-${String(dia.getMonth() + 1).padStart(2, "0")}-${String(dia.getDate()).padStart(2, "0")}`;
  const quien = informaElDia(dia, suplentes, await getReunionBackups(fechaHoy, fechaHoy));
  if (!quien) return { informa: null, dispositivos: 0 };
  const dispositivos = await avisarA(correosDeNombre(quien.nombre, personas), avisoTurnoReunion(quien.fecha, quien.cubreA));
  return { informa: quien.nombre, dispositivos };
}
