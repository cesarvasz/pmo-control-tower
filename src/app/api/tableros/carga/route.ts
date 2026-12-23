// src/app/api/tableros/carga/route.ts
// Carga de los Responsables (2026-12-23): las tareas abiertas de todos los proyectos (features/tableros/dominio/carga.ts).
//  GET → { asignaciones, personas } — de las tareas que el usuario no puede ver, solo el conteo (sin nombre, ID ni tablero);
//        personas: el directorio con lo que pide la pestaña «Disponibilidad» (nombre, rol, grupo, TLD, activo).
// La usan el tablero abierto (aviso al asignar y alerta de riesgo por sobrecarga) y la pestaña «Disponibilidad» de /tableros.

import { NextResponse } from "next/server";
import { exigirAccion } from "@/features/tableros/datos/puerta";
import { accesoDe, listarPersonasCorto } from "@/features/tableros/datos/tableros";
import { leerCarga } from "@/features/tableros/datos/carga";
import { respuestaDeError } from "@/features/tableros/datos/errores";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const me = await exigirAccion(request, "tableros_ver");
    const [asignaciones, personas] = await Promise.all([accesoDe(me).then(leerCarga), listarPersonasCorto()]);
    return NextResponse.json({
      asignaciones,
      personas: personas.map(({ id, nombre, activo, rol, grupo, tld }) => ({ id, nombre, activo, rol, grupo, tld })),
    });
  } catch (err) {
    return respuestaDeError(err);
  }
}
