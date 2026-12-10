// src/app/api/tableros/tableros/[id]/route.ts
// Un tablero. Pasa por la puerta de Tableros (o, si es de Iniciativas, la de la página «Gestión de Iniciativas»); cada
// operación revisa además su permiso con el motor (por tablero, columna y elemento).
//  GET                  → { tablero, grupos, columnas, elementos, personas, camposDirectorio, valoresApp, pasosEntregable, costosSoftware, acceso }
//  POST { op, ...datos } → ejecuta una operación del registro (features/tableros/datos/operaciones.ts)

import { NextResponse } from "next/server";
import { exigirAccesoTablero } from "@/features/tableros/datos/puerta";
import { accesoDe, leerExtras, leerTablero, leerTableroFila, listarPersonasCorto } from "@/features/tableros/datos/tableros";
import { ejecutarOperacion } from "@/features/tableros/datos/operaciones";
import { listarCamposDirectorio } from "@/features/tableros/datos/personas";
import { pasosDelTablero } from "@/features/tableros/datos/plantillas";
import { valoresApp } from "@/features/tableros/datos/calculadas-app";
import { leerCostosSoftware } from "@/features/tableros/datos/costos-software";
import { ErrorTablero, respuestaDeError } from "@/features/tableros/datos/errores";
import { puede } from "@/features/tableros/dominio/permisos";

export const dynamic = "force-dynamic";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function idDe(params: Promise<{ id: string }>): Promise<string> {
  const { id } = await params;
  if (!UUID_RE.test(id)) throw new ErrorTablero(404, "Tablero no encontrado");
  return id;
}

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const id = await idDe(params);
    const me = await exigirAccesoTablero(request, id);
    const acceso = await accesoDe(me);
    const [completo, personas, camposDirectorio] = await Promise.all([leerTablero(id, acceso), listarPersonasCorto(), listarCamposDirectorio()]);
    if (!completo) throw new ErrorTablero(404, "Tablero no encontrado");
    // Las columnas «Calculada por la app» las arma el servidor con las reglas de las métricas.
    const calculadas = await valoresApp(completo, new Map(personas.map((p) => [p.id, p])));
    // Los pasos que lleva un «Entregable» de desarrollo (solo en tableros nacidos de una plantilla).
    const pasosEntregable = await pasosDelTablero(completo.tablero);
    // El costo por hora de cada rol solo viaja al navegador si el tablero tiene una columna «Costo por horas» (la calcula allá mismo).
    const usaCostoHoras = completo.columnas.some((c) => c.tipo === "costo_horas" || c.tipo === "costo_cpm");
    const personasVista = usaCostoHoras ? personas : personas.map((p) => ({ ...p, costoHora: null }));
    // Los costos de software se suman al Plan Cost del resumen de arriba: solo en tableros con costo por CPM.
    const costosSoftware = completo.columnas.some((c) => c.tipo === "costo_cpm") ? await leerCostosSoftware(id) : [];
    return NextResponse.json({
      ...completo, ...(await leerExtras(completo, acceso)), personas: personasVista, camposDirectorio, valoresApp: calculadas, pasosEntregable, costosSoftware, acceso,
    });
  } catch (err) {
    return respuestaDeError(err);
  }
}

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const id = await idDe(params);
    const me = await exigirAccesoTablero(request, id);
    const acceso = await accesoDe(me);
    const tablero = await leerTableroFila(id);
    if (!tablero || !puede(acceso.usuario, "ver", tablero, acceso.reglas)) throw new ErrorTablero(404, "Tablero no encontrado");
    const datos = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    if (!datos || typeof datos !== "object") throw new ErrorTablero(400, "Datos inválidos");
    const res = await ejecutarOperacion(me, acceso, tablero, datos);
    return NextResponse.json(res ?? { ok: true });
  } catch (err) {
    return respuestaDeError(err);
  }
}
