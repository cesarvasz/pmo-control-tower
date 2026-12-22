// src/app/api/cron/weekly-snapshot/route.ts
// Disparado por Vercel Cron cada lunes 8am hora de Guatemala (vercel.json:
// "0 14 * * 1" — Vercel programa en UTC y Guatemala es UTC-6 todo el año,
// sin horario de verano). Recalcula EVM/Beneficio $ Confirmado/Calidad de
// Entregas/Cumplimiento de Entrega/NPS del portafolio COMPLETO (mismos
// números que las tarjetas de Control Tower, ver lib/weeklySnapshot.ts) y
// los guarda como un snapshot semanal en Supabase para el histórico.
//
// Protegido con CRON_SECRET: solo pasa la llamada de Vercel Cron; en producción, sin la variable se rechaza todo. Ver
// lib/cronAuth.ts.

import { NextResponse } from "next/server";
import { rechazoDeCron } from "@/lib/cronAuth";
import { fetchDashboardRaw } from "@/lib/fuentes";
import { listNpsRecords } from "@/lib/surveys";
import { getReqBaselines, getProjItemBaselines, getAttributions, getMetodologiaCalifs, getAtrasoDetalles, getBoardAlcances, getOnHold, saveWeeklySnapshot } from "@/lib/store";
import { buildDashboardData } from "@/lib/dashboardData";
import { aplicarOnHold } from "@/lib/onHold";
import { computeWeeklySnapshotMetrics } from "@/lib/weeklySnapshot";
import { calcConfirmacionRoi } from "@/lib/dashboard";
import { fetchRoiRows } from "@/lib/roi";
import { fetchClonacionRows } from "@/lib/clonacion";
import { mondayOfWeek, ymd } from "@/lib/business";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const rechazo = rechazoDeCron(request, "weekly-snapshot");
  if (rechazo) return rechazo;

  try {
    const [raw, baselines, projItemBaselines, npsRecords, delayAttributions, reprocesoAttributions, metodologiaCalifs, atrasoDetalles, boardAlcance, onHold, roi, clonacion] = await Promise.all([
      fetchDashboardRaw({ fresco: true }), // el histórico no se guarda con copias de caché (calendario, recordatorios)
      getReqBaselines(),
      getProjItemBaselines(),
      listNpsRecords(),
      getAttributions("delay"),
      getAttributions("reproceso"),
      getMetodologiaCalifs(),
      getAtrasoDetalles(),
      getBoardAlcances(),
      getOnHold(),
      fetchRoiRows(),
      fetchClonacionRows(),
    ]);

    // Lo que está en On Hold no cuenta en el histórico, igual que no cuenta en pantalla.
    const data = aplicarOnHold(buildDashboardData({
      ...raw, baselines, projItemBaselines, npsRecords,
      delayAttributions, reprocesoAttributions, metodologiaCalifs, atrasoDetalles, boardAlcance, onHold,
    }));

    // Confirmación vía ROI (Ahorro Ducafast + Ahorro Clonación) — reemplaza a
    // la de Monday, ver calcConfirmacionRoi en lib/dashboard.ts.
    const confirmacionRoi = calcConfirmacionRoi(roi.rows, clonacion.rows);
    const metrics = computeWeeklySnapshotMetrics(data, confirmacionRoi);
    const weekOf = ymd(mondayOfWeek(new Date()));
    await saveWeeklySnapshot(weekOf, metrics);

    return NextResponse.json({ ok: true, weekOf, ...metrics });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Error desconocido";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
