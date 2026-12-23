// src/app/api/dashboard/route.ts
// Route Handler: hace el Single Fetch seguro a Monday/Calendar en el servidor.
// Protegido: exige un access token de Supabase válido y correo del dominio permitido.

import { NextResponse } from "next/server";
import { fetchDashboardRaw } from "@/lib/fuentes";
import { listNpsRecords } from "@/lib/surveys";
import { decideBaselineUpdates } from "@/lib/projBaselineSync";
import { requireSession } from "@/lib/users";
import { getReqBaselines, saveReqBaseline, getProjItemBaselines, saveProjItemBaseline, getAttributions, getMetodologiaCalifs, getAtrasoDetalles, getBoardAlcances, getOnHold, getClases } from "@/lib/store";
import type { BoardItem, ProjBoardRaw } from "@/types";

// IDs de columnas REQ necesarios para baseline (mismo valor que REQ_COLS en process.ts).
const BL_COLS = { costRH: "labor_budget_spent", costSft: "numeric_mm3gbavc" };

function parseNum(v: string | null | undefined): number {
  const n = parseFloat((v ?? "").replace(/[^0-9.\-]/g, ""));
  return isNaN(n) ? 0 : n;
}

function getCol(item: BoardItem, id: string): string {
  return item.column_values.find((c) => c.id === id)?.text ?? "";
}

async function syncBaselines(reqItems: BoardItem[], baselines: Awaited<ReturnType<typeof getReqBaselines>>) {

  // Items a guardar/actualizar:
  // - Sin baseline → siempre guardar (costRH + costSft, aunque costSft sea 0).
  // - Baseline existe con costSft = 0 y ahora costSft > 0 → actualizar con nueva suma.
  // - Baseline existe con costSft > 0 → nunca sobreescribir.
  const toSave: { id: string; costRH: number; costSft: number }[] = [];

  for (const item of reqItems) {
    const costRH = parseNum(getCol(item, BL_COLS.costRH));
    const costSft = parseNum(getCol(item, BL_COLS.costSft));
    const existing = baselines[item.id];

    if (!existing) {
      toSave.push({ id: item.id, costRH, costSft });
    } else if (existing.costSft === 0 && costSft > 0) {
      toSave.push({ id: item.id, costRH, costSft });
    }
  }

  await Promise.all(
    toSave.map(({ id, costRH, costSft }) => saveReqBaseline(id, { costRH, costSft }))
  );

  // Reflejar los cambios en el mapa en memoria para la respuesta actual.
  const savedAt = new Date().toISOString();
  for (const { id, costRH, costSft } of toSave) {
    baselines[id] = { costRH, costSft, savedAt };
  }
  return baselines;
}

/** Misma regla que /api/dashboard/board/[boardId] (ver lib/projBaselineSync) —
 *  aquí se mantiene la lectura de TODA la colección de una sola vez (más
 *  barato que un getAll por board cuando de todos modos se necesitan los ~14
 *  boards juntos), pero la decisión de qué guardar es la MISMA función pura. */
async function syncProjItemBaselines(projRaw: ProjBoardRaw[], baselines: Awaited<ReturnType<typeof getProjItemBaselines>>) {
  const toSave: { id: string; boardId: string; cost: number }[] = [];

  for (const board of projRaw) {
    for (const { id, cost } of decideBaselineUpdates(board.items_page.items, baselines)) {
      toSave.push({ id, boardId: board.id, cost });
      // Subitems no se guardan — EV/PV solo usan items de nivel superior.
    }
  }

  await Promise.all(
    toSave.map(({ id, boardId, cost }) => saveProjItemBaseline(id, { boardId, cost }))
  );

  const savedAt = new Date().toISOString();
  for (const { id, boardId, cost } of toSave) {
    baselines[id] = { boardId, cost, savedAt };
  }
  return baselines;
}

export const dynamic = "force-dynamic";

/** Cronómetro para la cabecera Server-Timing: DevTools (pestaña Red → Tiempos) muestra cuánto tardó cada parte. */
function cronometro() {
  const marcas: string[] = [];
  let antes = performance.now();
  return {
    marca(nombre: string) {
      const ahora = performance.now();
      marcas.push(`${nombre};dur=${(ahora - antes).toFixed(0)}`);
      antes = ahora;
    },
    cabecera: () => marcas.join(", "),
  };
}

/** ?unirse=<ms> de la recarga en vivo: entero ≥ 0, a lo más 15 min (la vida de la copia). Sin él o inválido = 0. */
function msUnirseDe(valor: string | null): number {
  const n = Number(valor);
  return Number.isFinite(n) && n > 0 ? Math.min(Math.floor(n), 15 * 60_000) : 0;
}

export async function GET(request: Request) {
  const t = cronometro();
  // 1. Autenticación/autorización (token + dominio).
  try {
    await requireSession(request.headers.get("authorization"));
  } catch (err) {
    const code = err instanceof Error ? err.message : "unauthorized";
    if (code === "no-token" || code === "invalid-token")
      return NextResponse.json({ error: "No autenticado" }, { status: 401 });
    if (code === "domain-not-allowed")
      return NextResponse.json({ error: "Dominio no autorizado" }, { status: 403 });
    // Admin SDK sin configurar u otro error de verificación.
    return NextResponse.json({ error: code }, { status: 500 });
  }
  t.marca("sesion");

  // 2. Single Fetch a Monday + sync baselines en Supabase. Lo de Supabase no depende de Monday: se lee A LA VEZ
  //    que fetchDashboardRaw (antes esperaba a que terminara); solo la decisión de qué base guardar necesita a los dos.
  try {
    let tFuentes = 0, tApp = 0;
    const desde = performance.now();
    const params = new URL(request.url).searchParams;
    const fresco = params.get("fresco") === "1";
    const [data, [reqBaselines, projBaselines, npsRecords, delayAttributions, reprocesoAttributions, ckuDelayAttributions, ckuReprocesoAttributions, metodologiaCalifs, atrasoDetalles, boardAlcance, onHold, clases]] = await Promise.all([
      // ?fresco=1 («Actualizar», la recarga tras guardar, la recarga en vivo): sin la copia del dashboard (ver fetchDashboardRaw)
      // y sin unirse a una lectura que ya iba en camino: pudo empezar antes de lo que se acaba de guardar y no traerlo. La
      // recarga en vivo dice además hasta qué tan atrás le sirve (?unirse=ms, msParaUnirse en lib/enVivoRecarga.ts): una lectura
      // que empezó después ya trae lo que tiene que ver, así que se une a la que va en camino o usa la recién hecha. Con varias
      // pantallas abiertas, un cambio cuesta una lectura y no una por pantalla.
      fetchDashboardRaw({ sinCopia: fresco, unirseMs: fresco ? msUnirseDe(params.get("unirse")) : undefined })
        .finally(() => { tFuentes = performance.now() - desde; }),
      Promise.all([
        getReqBaselines(),
        getProjItemBaselines(),
        listNpsRecords(),
        getAttributions("delay"),
        getAttributions("reproceso"),
        getAttributions("delay-cku"),
        getAttributions("reproceso-cku"),
        getMetodologiaCalifs(),
        getAtrasoDetalles(),
        getBoardAlcances(),
        getOnHold(),
        getClases(),
      ]).finally(() => { tApp = performance.now() - desde; }),
    ]);
    t.marca("datos");
    const [baselines, projItemBaselines] = await Promise.all([
      syncBaselines(data.reqItems, reqBaselines),
      syncProjItemBaselines(data.projRaw, projBaselines),
    ]);
    t.marca("bases");
    const cuerpo = JSON.stringify({ ...data, baselines, projItemBaselines, npsRecords, delayAttributions, reprocesoAttributions, ckuDelayAttributions, ckuReprocesoAttributions, metodologiaCalifs, atrasoDetalles, boardAlcance, onHold, clases });
    t.marca("json");
    const tiempos = `${t.cabecera()}, fuentes;dur=${tFuentes.toFixed(0)}, app;dur=${tApp.toFixed(0)}`;
    return new NextResponse(cuerpo, { headers: { "Content-Type": "application/json", "Server-Timing": tiempos } });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Error desconocido";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
