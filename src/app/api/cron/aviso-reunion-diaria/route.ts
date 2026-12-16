// src/app/api/cron/aviso-reunion-diaria/route.ts
// Cron (Vercel Cron, lunes a viernes 7:30 Guatemala = 13:30 UTC; ver vercel.json): aviso push a quien le toca informar hoy en
// la Reunión Diaria (fase 5 de la app móvil; ver lib/avisoReunion.ts). Antes iba en el cron de las 9:00 de los
// recordatorios de New Limit Date; se separó para que llegue antes de la reunión.
//
// Protegido con CRON_SECRET (misma convención que los otros crons): si la variable existe se exige
// "Authorization: Bearer $CRON_SECRET"; sin ella se deja pasar para probarlo en local.

import { NextResponse } from "next/server";
import { avisarTurnoReunion } from "@/lib/avisoReunion";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (secret && request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "No autenticado" }, { status: 401 });
  }
  try {
    return NextResponse.json(await avisarTurnoReunion());
  } catch (err) {
    console.error("cron · aviso de la Reunión Diaria falló:", err);
    return NextResponse.json({ error: err instanceof Error ? err.message : "Error" }, { status: 500 });
  }
}
