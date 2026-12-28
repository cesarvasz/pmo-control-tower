// src/app/api/tableros/tableros/[id]/route.ts
// Un tablero. Pasa por la puerta de Tableros (o, si es de Estrategia, la de la página «Estrategia»); cada
// operación revisa además su permiso con el motor (por tablero, columna y elemento).
//  GET                  → { tablero, grupos, columnas, elementos, personas, camposDirectorio, valoresApp, pasosEntregable, pasosEntregableInnovacion, pasosEntregableOtro, costosSoftware,
//                           solicitudesFecha, nombresRolAtraso, acceso }
//  POST { op, ...datos } → ejecuta una operación del registro (features/tableros/datos/operaciones.ts)

import { NextResponse } from "next/server";
import { exigirAccesoTablero } from "@/features/tableros/datos/puerta";
import { accesoDe, leerExtras, leerTablero, leerTableroFila, listarPersonasCorto } from "@/features/tableros/datos/tableros";
import { ejecutarOperacion } from "@/features/tableros/datos/operaciones";
import { listarCamposDirectorio } from "@/features/tableros/datos/personas";
import { cpmBloqueadoDelTablero, pasosDelTablero } from "@/features/tableros/datos/plantillas";
import { valoresApp } from "@/features/tableros/datos/calculadas-app";
import { leerCostosSoftware } from "@/features/tableros/datos/costos-software";
import { ErrorTablero, respuestaDeError } from "@/features/tableros/datos/errores";
import { listarSolicitudesDeTablero, nombresPorRolAtraso } from "@/features/tableros/datos/nueva-fecha";
import { nuevaFechaConAprobacion, puedeResolver } from "@/features/tableros/dominio/nueva-fecha";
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
    // Este GET corre al abrir el tablero y después de CADA cambio: lo que no depende entre sí se lee a la vez.
    const accesoP = accesoDe(me);
    const [acceso, completo, personas, camposDirectorio] = await Promise.all([
      accesoP, accesoP.then((a) => leerTablero(id, a)), listarPersonasCorto(), listarCamposDirectorio(),
    ]);
    if (!completo) throw new ErrorTablero(404, "Tablero no encontrado");
    // New Limit Date con aprobación del Sponsor: las solicitudes de sus celdas (pendientes e historial), y si quien mira puede resolverlas.
    const conSolicitudes = completo.columnas.some((c) => nuevaFechaConAprobacion(completo.tablero, c));
    const [calculadas, pasos, cpmBloqueado, costosSoftware, solicitudes, nombresRolAtraso, extras] = await Promise.all([
      // Las columnas «Calculada por la app» las arma el servidor con las reglas de las métricas.
      valoresApp(completo, new Map(personas.map((p) => [p.id, p]))),
      // Los pasos que lleva un «Entregable» de desarrollo (solo en tableros nacidos de una plantilla).
      pasosDelTablero(completo.tablero),
      // Si su plantilla bloquea las fechas CPM (solo un Admin las escribe a mano).
      cpmBloqueadoDelTablero(completo.tablero),
      // Los costos de software se suman al Plan Cost del resumen de arriba: solo en tableros con costo por CPM.
      completo.columnas.some((c) => c.tipo === "costo_cpm") ? leerCostosSoftware(id) : [],
      conSolicitudes ? listarSolicitudesDeTablero(id) : [],
      // Quién es el PM, el CKU y el Sponsor del proyecto: el popup del responsable del atraso muestra el rol con su nombre.
      conSolicitudes ? nombresPorRolAtraso(completo.tablero) : null,
      leerExtras(completo, acceso),
    ]);
    // El costo por hora de cada rol solo viaja al navegador si el tablero tiene una columna «Costo por horas» (la calcula allá mismo).
    const usaCostoHoras = completo.columnas.some((c) => c.tipo === "costo_horas" || c.tipo === "costo_cpm");
    const personasVista = usaCostoHoras ? personas : personas.map((p) => ({ ...p, costoHora: null }));
    const solicitudesFecha = solicitudes.map((s) => ({ ...s, puedoResolver: puedeResolver(s, me.email, acceso.usuario.esAdmin) }));
    return NextResponse.json({
      ...completo, ...extras, personas: personasVista, camposDirectorio, valoresApp: calculadas,
      pasosEntregable: pasos.desarrollo, pasosEntregableInnovacion: pasos.innovacion, pasosEntregableOtro: pasos.otro, cpmBloqueado, costosSoftware, solicitudesFecha, nombresRolAtraso, acceso,
    });
  } catch (err) {
    return respuestaDeError(err);
  }
}

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const id = await idDe(params);
    const me = await exigirAccesoTablero(request, id);
    const [acceso, tablero, cuerpo] = await Promise.all([accesoDe(me), leerTableroFila(id), request.json().catch(() => null)]);
    if (!tablero || !puede(acceso.usuario, "ver", tablero, acceso.reglas)) throw new ErrorTablero(404, "Tablero no encontrado");
    const datos = cuerpo as Record<string, unknown> | null;
    if (!datos || typeof datos !== "object") throw new ErrorTablero(400, "Datos inválidos");
    const res = await ejecutarOperacion(me, acceso, tablero, datos);
    return NextResponse.json(res ?? { ok: true });
  } catch (err) {
    return respuestaDeError(err);
  }
}
