// src/app/api/cron/recordatorios-nueva-fecha/route.ts
// Cron diario (Vercel Cron, lunes a viernes 9:00 Guatemala = 15:00 UTC; ver vercel.json): recordatorio de las New Limit
// Date que siguen esperando la aprobación del Sponsor; a cada aprobador le llega otra vez la tarjeta por Google Chat. Ver
// features/tableros/datos/nueva-fecha.ts. El aviso de la Reunión Diaria tiene su propio cron (7:30): /api/cron/aviso-reunion-diaria.
//
// Protegido con CRON_SECRET (misma convención que /api/cron/weekly-snapshot): si la variable existe se exige
// "Authorization: Bearer $CRON_SECRET"; sin ella se deja pasar para probarlo en local.

import { NextResponse } from "next/server";
import { recordarPendientes } from "@/features/tableros/datos/nueva-fecha";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (secret && request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "No autenticado" }, { status: 401 });
  }
  try {
    return NextResponse.json(await recordarPendientes());
  } catch (err) {
    console.error("cron diario · recordatorios falló:", err);
    return NextResponse.json({ error: err instanceof Error ? err.message : "Error" }, { status: 500 });
  }
}
