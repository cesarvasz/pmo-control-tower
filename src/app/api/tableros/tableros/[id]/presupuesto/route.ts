// src/app/api/tableros/tableros/[id]/presupuesto/route.ts
// PMIS · presupuesto y costo real de un proyecto (tablero). Ver y editar: `presupuesto_administrar`; aprobar y validar: `presupuesto_aprobar`.
//  GET                   → { categorias, vigente, borrador, versiones, costos, rhPorFase, resumen }
//  POST { op: "guardar_borrador", partidas, nota? }   → crea o actualiza el borrador
//  POST { op: "aprobar", presupuestoId }              → aprueba el borrador (acción presupuesto_aprobar)
//  POST { op: "registrar_costo", ...costo }           → un costo directo (no horas)
//  POST { op: "validar_costo" | "rechazar_costo", costoId } → acción presupuesto_aprobar

import { NextResponse } from "next/server";
import { requireSession } from "@/lib/users";
import { tieneAccionTableros } from "@/features/tableros/dominio/acciones";
import { ErrorTablero, respuestaDeError } from "@/features/tableros/datos/errores";
import { aprobarBorrador, decidirCosto, guardarBorrador, leerPanelPresupuesto, registrarCosto } from "@/features/tableros/datos/presupuesto";
import { leerTableroFila } from "@/features/tableros/datos/tableros";

export const dynamic = "force-dynamic";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function entrar(request: Request, params: Promise<{ id: string }>, aprobar = false) {
  const { id } = await params;
  if (!UUID_RE.test(id)) throw new ErrorTablero(404, "Tablero no encontrado");
  const me = await requireSession(request.headers.get("authorization"));
  const permisos = me.permissions;
  const ok = aprobar ? tieneAccionTableros(permisos, "presupuesto_aprobar")
    : tieneAccionTableros(permisos, "presupuesto_administrar") || tieneAccionTableros(permisos, "presupuesto_aprobar");
  if (!ok) throw new Error("forbidden");
  if (!(await leerTableroFila(id))) throw new ErrorTablero(404, "Tablero no encontrado");
  return { id, me };
}

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id, me } = await entrar(request, params);
    return NextResponse.json(await leerPanelPresupuesto(me, id));
  } catch (err) {
    return respuestaDeError(err);
  }
}

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const d = ((await request.json().catch(() => null)) ?? {}) as Record<string, unknown>;
    const op = d.op;
    const { id, me } = await entrar(request, params, op === "aprobar" || op === "validar_costo" || op === "rechazar_costo");
    if (op === "guardar_borrador") await guardarBorrador(id, d.partidas, d.nota, me);
    else if (op === "aprobar") await aprobarBorrador(id, d.presupuestoId, me);
    else if (op === "registrar_costo") await registrarCosto(id, d, me);
    else if (op === "validar_costo") await decidirCosto(id, d.costoId, "validado", me);
    else if (op === "rechazar_costo") await decidirCosto(id, d.costoId, "rechazado", me);
    else throw new ErrorTablero(400, "Operación desconocida");
    return NextResponse.json(await leerPanelPresupuesto(me, id));
  } catch (err) {
    return respuestaDeError(err);
  }
}
