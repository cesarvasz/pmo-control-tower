// /prioridad/<nombre>/datos — el enlace de DATOS de la vista pública de una prioridad (2026-12-29, pedido del usuario): lo mismo
// que muestra /prioridad/<nombre>, en JSON, para que otra página lo lea y lo pinte a su manera. SIN sesión, como la vista (el
// enlace es la llave), y solo de lectura: los acuerdos se siguen registrando desde la vista (/api/prioridad-publica/acuerdos).
//  GET /prioridad/aduana/datos[?anio=2027] → 200 DatosPublicos: prioridad, EVM (de la prioridad y de cada Proyecto/PML ligado),
//                                             Avance vs Plan, acuerdos con su estado del día y cuántos riesgos tiene
//                                         → 404 DatosNoEncontrada: por qué, y las prioridades posibles con sus enlaces
// La forma del JSON, en lib/prioridadPublica.ts (datosPublicos). Se puede leer desde el navegador de otro sitio (CORS abierto) o
// desde su servidor. El EVM y los riesgos salen de la misma copia que la vista (se recalcula a lo más cada minuto); los acuerdos,
// de la base.

import { NextResponse } from "next/server";
import { vistaPublicaDePrioridad } from "@/lib/prioridadPublicaServidor";
import { ahoraGuatemalaLocal, anioDe, datosNoEncontrada, datosPublicos, isoLocal, textoDe } from "@/lib/prioridadPublica";

export const dynamic = "force-dynamic";

const CABECERAS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Cache-Control": "no-store",
  "X-Robots-Tag": "noindex, nofollow",
} as const;

export function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CABECERAS });
}

export async function GET(request: Request, { params }: { params: Promise<{ nombre: string }> }) {
  const { nombre } = await params;
  const url = new URL(request.url);
  try {
    const r = await vistaPublicaDePrioridad(textoDe(nombre), anioDe(url.searchParams.get("anio")));
    if (r.tipo === "no-encontrada") {
      return NextResponse.json(datosNoEncontrada(r, url.origin), { status: 404, headers: CABECERAS });
    }
    const hoy = isoLocal(ahoraGuatemalaLocal());
    return NextResponse.json(datosPublicos(r.vista, r.acuerdos.acuerdos, hoy, url.origin), { headers: CABECERAS });
  } catch (err) {
    console.error("[prioridad/datos]", err);
    return NextResponse.json({ error: "No se pudieron leer los datos de la prioridad" }, { status: 500, headers: CABECERAS });
  }
}
