// src/app/api/cron/aviso-reunion-diaria/route.ts
// Cron (Vercel Cron, lunes a viernes 7:30 Guatemala = 13:30 UTC; ver vercel.json): aviso push a quien le toca informar hoy en
// la Reunión Diaria (fase 5 de la app móvil; ver lib/avisoReunion.ts). Antes iba en el cron de las 9:00 de los
// recordatorios de New Limit Date; se separó para que llegue antes de la reunión.
//
// Protegido con CRON_SECRET: solo pasa la llamada de Vercel Cron; en producción, sin la variable se rechaza todo. Ver
// lib/cronAuth.ts.

import { NextResponse } from "next/server";
import { rechazoDeCron } from "@/lib/cronAuth";
import { avisarTurnoReunion } from "@/lib/avisoReunion";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(request: Request) {
  const rechazo = rechazoDeCron(request, "aviso-reunion-diaria");
  if (rechazo) return rechazo;
  try {
    return NextResponse.json(await avisarTurnoReunion());
  } catch (err) {
    console.error("cron · aviso de la Reunión Diaria falló:", err);
    return NextResponse.json({ error: err instanceof Error ? err.message : "Error" }, { status: 500 });
  }
}
