// src/app/api/tableros/personas/costos-rol/route.ts
// Costo por hora de cada ROL del directorio (base del costo calculado por horas trabajadas).
// Es un dato sensible: verlo y cambiarlo exige directorio_administrar.
//  GET                          → { costos: [{ rol, costoHora }] }
//  PUT  { rol, costoHora|null } → guarda el costo de un rol (vacío / null = lo quita) → { costoHora }

import { NextResponse } from "next/server";
import { exigirAccion } from "@/features/tableros/datos/puerta";
import { respuestaDeError } from "@/features/tableros/datos/errores";
import { guardarCostoRol, listarCostosRol } from "@/features/tableros/datos/personas";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    await exigirAccion(request, "directorio_administrar");
    return NextResponse.json({ costos: await listarCostosRol() });
  } catch (err) {
    return respuestaDeError(err);
  }
}

export async function PUT(request: Request) {
  try {
    const me = await exigirAccion(request, "directorio_administrar");
    const d = ((await request.json().catch(() => null)) ?? {}) as { rol?: unknown; costoHora?: unknown };
    return NextResponse.json({ costoHora: await guardarCostoRol(d.rol, d.costoHora, me.email) });
  } catch (err) {
    return respuestaDeError(err);
  }
}
