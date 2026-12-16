// src/app/api/cron/recordatorios-nueva-fecha/route.ts
// Cron diario (Vercel Cron, lunes a viernes 9:00 Guatemala = 15:00 UTC; ver vercel.json). Hace dos cosas independientes:
//  · Recordatorio de las New Limit Date que siguen esperando la aprobación del Sponsor: a cada aprobador le llega otra vez la
//    tarjeta por Google Chat. Ver features/tableros/datos/nueva-fecha.ts.
//  · Aviso push a quien le toca informar hoy en la Reunión Diaria (fase 5 de la app móvil; ver lib/avisoReunion.ts). Va en este
//    mismo cron para no sumar otro a vercel.json.
// Si una falla, la otra igual corre.
//
// Protegido con CRON_SECRET (misma convención que /api/cron/weekly-snapshot): si la variable existe se exige
// "Authorization: Bearer $CRON_SECRET"; sin ella se deja pasar para probarlo en local.

import { NextResponse } from "next/server";
import { recordarPendientes } from "@/features/tableros/datos/nueva-fecha";
import { avisarTurnoReunion } from "@/lib/avisoReunion";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const resultado = (r: PromiseSettledResult<unknown>) =>
  r.status === "fulfilled" ? r.value : { error: r.reason instanceof Error ? r.reason.message : "Error" };

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (secret && request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "No autenticado" }, { status: 401 });
  }
  const [recordatorios, reunion] = await Promise.allSettled([recordarPendientes(), avisarTurnoReunion()]);
  for (const [nombre, r] of [["recordatorios", recordatorios], ["reunión diaria", reunion]] as const) {
    if (r.status === "rejected") console.error(`cron diario · ${nombre} falló:`, r.reason);
  }
  const fallo = recordatorios.status === "rejected" && reunion.status === "rejected";
  return NextResponse.json({ ...(resultado(recordatorios) as object), reunionDiaria: resultado(reunion) }, { status: fallo ? 500 : 200 });
}
