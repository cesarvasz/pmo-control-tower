// src/app/api/prioridades/acuerdos/route.ts
// Acuerdos de Prioridades GG (2026-12-29), bloque «Acuerdos» de /prioridades. Reglas en features/tableros/dominio/acuerdos.ts.
//  GET   ?prioridad=<id>                                  → { acuerdos, responsables, puedeEditar } (quien tiene la página)
//  POST  { prioridadId, acuerdo, responsable, fecha }     → registra un acuerdo «en curso» (acción edit_acuerdos_gg)
//        responsable = "gg" (Gerencia General) o el id de una persona activa del directorio
//  PATCH { id, estado: "cumplido" | "desestimado" }       → lo cierra; no se revierte (acción edit_acuerdos_gg)

import { NextResponse } from "next/server";
import { requireAction, requirePage } from "@/lib/users";
import { cerrarAcuerdo, crearAcuerdo, listarAcuerdos } from "@/features/tableros/datos/acuerdos";
import { respuestaDeError } from "@/features/tableros/datos/errores";
import { esCierreAcuerdo } from "@/features/tableros/dominio/acuerdos";
import { esUuid } from "@/features/tableros/dominio/minutas";

export const dynamic = "force-dynamic";

const ACCION = "edit_acuerdos_gg";

async function cuerpo(request: Request): Promise<Record<string, unknown> | null> {
  const b = await request.json().catch(() => null);
  return b && typeof b === "object" && !Array.isArray(b) ? (b as Record<string, unknown>) : null;
}

export async function GET(request: Request) {
  try {
    const me = await requirePage(request.headers.get("authorization"), "prioridades");
    const prioridad = new URL(request.url).searchParams.get("prioridad") ?? "";
    if (!esUuid(prioridad)) return NextResponse.json({ error: "Falta la prioridad" }, { status: 400 });
    return NextResponse.json({ ...(await listarAcuerdos(prioridad)), puedeEditar: !!me.permissions.actions[ACCION] });
  } catch (err) {
    return respuestaDeError(err);
  }
}

export async function POST(request: Request) {
  try {
    const me = await requireAction(request.headers.get("authorization"), ACCION);
    const b = await cuerpo(request);
    if (!b || !esUuid(b.prioridadId)) return NextResponse.json({ error: "Falta la prioridad" }, { status: 400 });
    return NextResponse.json({ ok: true, id: await crearAcuerdo(b.prioridadId, me, b) });
  } catch (err) {
    return respuestaDeError(err);
  }
}

export async function PATCH(request: Request) {
  try {
    const me = await requireAction(request.headers.get("authorization"), ACCION);
    const b = await cuerpo(request);
    if (!b || !esUuid(b.id) || !esCierreAcuerdo(b.estado)) {
      return NextResponse.json({ error: "Parámetros inválidos" }, { status: 400 });
    }
    await cerrarAcuerdo(b.id, b.estado, me);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return respuestaDeError(err);
  }
}
