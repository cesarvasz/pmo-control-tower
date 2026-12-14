// src/app/api/iniciativas/revision/route.ts
// Un Admin NO aprueba una iniciativa «Aprobada» (todavía sin Clase) desde Calidad y Cumplimiento → Aprobadas: la RECHAZA o la REGRESA (pedido 2026-12-14).
//  · regresar → Status «Regresada»: el PM la ve en Gestión de Iniciativas y puede volver a aprobarla (vuelve a «Aprobada» y a la lista del Admin).
//  · rechazar → Status «No aprobada»: queda cerrada y fuera de toda métrica.
// Requiere la acción «edit_clasificacion» (la misma de asignar la Clase: Admin siempre; otros roles se la otorgan en /roles).
//  POST  body: { iniId: "IN-161", decision: "rechazar" | "regresar", motivo?: string (opcional, máx. 500) } → { decision, status }

import { NextResponse } from "next/server";
import { requireAction } from "@/lib/users";
import { ErrorTablero, respuestaDeError } from "@/features/tableros/datos/errores";
import { leerTableroFila } from "@/features/tableros/datos/tableros";
import { ejecutarOperacion } from "@/features/tableros/datos/operaciones";
import { tableroDeIniciativas, ACCESO_SISTEMA_INICIATIVAS } from "@/features/tableros/datos/iniciativas-app";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const me = await requireAction(request.headers.get("authorization"), "edit_clasificacion");
    const body = (await request.json().catch(() => null)) as { iniId?: unknown; decision?: unknown; motivo?: unknown } | null;
    const iniId = typeof body?.iniId === "string" ? body.iniId.trim() : "";
    if (!iniId) return NextResponse.json({ error: "Falta el Ini ID" }, { status: 400 });
    const id = await tableroDeIniciativas();
    const tablero = id ? await leerTableroFila(id) : null;
    if (!tablero) throw new ErrorTablero(404, "No hay un tablero de Iniciativas");
    // La puerta es la acción de arriba (no los permisos del tablero: el PM no necesita editar el Status para que un Admin revise su iniciativa).
    const res = await ejecutarOperacion(me, ACCESO_SISTEMA_INICIATIVAS, tablero, { op: "iniciativa.revisar", iniId, decision: body?.decision, motivo: body?.motivo });
    return NextResponse.json(res ?? { ok: true });
  } catch (err) {
    return respuestaDeError(err);
  }
}
