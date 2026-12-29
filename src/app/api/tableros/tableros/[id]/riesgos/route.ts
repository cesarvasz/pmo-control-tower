// src/app/api/tableros/tableros/[id]/riesgos/route.ts
// Riesgos de un tablero de proyecto (2026-12-29, features/tableros/datos/riesgos.ts). Pasa por la puerta de Tableros y por el
// motor de permisos del tablero (quién ve y quién edita lo decide dominio/riesgos.ts).
//  GET                                      → { riesgos, puedoEditar }
//  POST { op: "crear", ...campos }           → { riesgoId }
//  POST { op: "guardar", riesgoId, ...campos } · { op: "borrar", riesgoId }

import { NextResponse } from "next/server";
import { exigirAccesoTablero } from "@/features/tableros/datos/puerta";
import { accesoDe, leerTableroFila } from "@/features/tableros/datos/tableros";
import { ErrorTablero, respuestaDeError } from "@/features/tableros/datos/errores";
import { puede } from "@/features/tableros/dominio/permisos";
import { borrarRiesgo, crearRiesgo, guardarRiesgo, listarRiesgos } from "@/features/tableros/datos/riesgos";

export const dynamic = "force-dynamic";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function contexto(request: Request, params: Promise<{ id: string }>) {
  const { id } = await params;
  if (!UUID_RE.test(id)) throw new ErrorTablero(404, "Tablero no encontrado");
  const me = await exigirAccesoTablero(request, id);
  const [acceso, tablero] = await Promise.all([accesoDe(me), leerTableroFila(id)]);
  if (!tablero || !puede(acceso.usuario, "ver", tablero, acceso.reglas)) throw new ErrorTablero(404, "Tablero no encontrado");
  return { me, acceso, tablero };
}

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { acceso, tablero } = await contexto(request, params);
    return NextResponse.json(await listarRiesgos(tablero, acceso));
  } catch (err) {
    return respuestaDeError(err);
  }
}

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const [{ me, acceso, tablero }, cuerpo] = await Promise.all([contexto(request, params), request.json().catch(() => null)]);
    const d = cuerpo as Record<string, unknown> | null;
    if (!d || typeof d !== "object") throw new ErrorTablero(400, "Datos inválidos");
    switch (d.op) {
      case "crear":
        return NextResponse.json({ riesgoId: await crearRiesgo(tablero, acceso, me, d) });
      case "guardar":
        await guardarRiesgo(tablero, acceso, me, d);
        return NextResponse.json({ ok: true });
      case "borrar":
        await borrarRiesgo(tablero, acceso, d.riesgoId);
        return NextResponse.json({ ok: true });
      default:
        throw new ErrorTablero(400, "Operación desconocida");
    }
  } catch (err) {
    return respuestaDeError(err);
  }
}
