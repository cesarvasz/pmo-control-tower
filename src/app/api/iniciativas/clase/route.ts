// src/app/api/iniciativas/clase/route.ts
// Asigna (o corrige) la Clase A, B o C de una iniciativa APROBADA desde la pestaña «Aprobadas» de Calidad & Cumplimiento.
// Al aprobar una iniciativa ya no se pregunta la Clase: queda en el Status «Aprobada» y aquí un Admin elige una PLANTILLA (las plantillas
// llevan su Clase, que se les pone en Tableros → Plantillas). La iniciativa toma la Clase de la plantilla y su Status pasa a PM "A" / "B" / "C";
// y si aún no tiene proyecto, la app lo crea desde esa plantilla (fuera de Monday) y desde ahí se mide como proyecto según su Clase.
// Requiere la acción «edit_clasificacion» (Admin siempre; otros roles se la otorgan en /roles).
//  GET   → { plantillas: [{ id, nombre, clase }], proyectos: { "IN-161": { id, codigo, nombre } } }
//          las plantillas que ya tienen Clase y los proyectos que nacieron de iniciativas (por Ini ID)
//  POST  body: { iniId: "IN-161", plantillaId: "<uuid>", fechaInicio: "2026-12-14" } → { clase, plantilla, proyecto: { id, codigo, nombre, creado } | null }
//          fechaInicio es obligatoria cuando se va a CREAR el proyecto (de ella se calcula el CPM); si ya existe, solo se corrige la Clase y se ignora

import { NextResponse } from "next/server";
import { requireAction } from "@/lib/users";
import { ErrorTablero, respuestaDeError } from "@/features/tableros/datos/errores";
import { leerTableroFila } from "@/features/tableros/datos/tableros";
import { ejecutarOperacion } from "@/features/tableros/datos/operaciones";
import { plantillasConClase } from "@/features/tableros/datos/plantillas";
import { proyectosPorIniciativa } from "@/features/tableros/datos/proyecto-iniciativa";
import { tableroDeIniciativas, ACCESO_SISTEMA_INICIATIVAS } from "@/features/tableros/datos/iniciativas-app";

export const dynamic = "force-dynamic";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(request: Request) {
  try {
    await requireAction(request.headers.get("authorization"), "edit_clasificacion");
    const [plantillas, proyectos] = await Promise.all([plantillasConClase(), proyectosPorIniciativa()]);
    return NextResponse.json({ plantillas, proyectos });
  } catch (err) {
    return respuestaDeError(err);
  }
}

export async function POST(request: Request) {
  try {
    const me = await requireAction(request.headers.get("authorization"), "edit_clasificacion");
    const body = (await request.json().catch(() => null)) as { iniId?: unknown; plantillaId?: unknown; fechaInicio?: unknown } | null;
    const iniId = typeof body?.iniId === "string" ? body.iniId.trim() : "";
    if (!iniId) return NextResponse.json({ error: "Falta el Ini ID" }, { status: 400 });
    const plantillaId = typeof body?.plantillaId === "string" ? body.plantillaId : "";
    if (!UUID_RE.test(plantillaId)) return NextResponse.json({ error: "Elige una plantilla" }, { status: 400 });
    const id = await tableroDeIniciativas();
    const tablero = id ? await leerTableroFila(id) : null;
    if (!tablero) throw new ErrorTablero(404, "No hay un tablero de Iniciativas");
    // La puerta es la acción de arriba (no los permisos del tablero: el PM no necesita editar el Status para que un Admin la clasifique).
    const res = await ejecutarOperacion(me, ACCESO_SISTEMA_INICIATIVAS, tablero, { op: "iniciativa.clasificar", iniId, plantillaId, fechaInicio: body?.fechaInicio });
    return NextResponse.json(res ?? { ok: true });
  } catch (err) {
    return respuestaDeError(err); // los del tablero (403/404/409…) con su mensaje; los demás, como el resto de las rutas
  }
}
