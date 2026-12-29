// src/app/api/tableros/riesgos/alertas/route.ts
// Alertas de riesgos vencidos para la campanita (2026-12-29, regla del PMIS: «si pasó la fecha planificada y no hay fecha real, se
// genera una alerta al responsable y al PM»). Cualquiera con sesión ve SOLO las suyas: las de los riesgos de los que es responsable
// y las de los proyectos donde es el PM (features/tableros/datos/riesgos.ts → alertasRiesgos).
//  GET ?hoy=AAAA-MM-DD → { alertas }

import { NextResponse } from "next/server";
import { requireSession } from "@/lib/users";
import { usuarioTableros } from "@/features/tableros/datos/puerta";
import { alertasRiesgos } from "@/features/tableros/datos/riesgos";
import { ErrorTablero, respuestaDeError } from "@/features/tableros/datos/errores";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const me = await requireSession(request.headers.get("authorization"));
    const hoy = new URL(request.url).searchParams.get("hoy") ?? "";
    if (!/^\d{4}-\d{2}-\d{2}$/.test(hoy)) throw new ErrorTablero(400, "Falta la fecha de hoy (AAAA-MM-DD)");
    return NextResponse.json({ alertas: await alertasRiesgos(await usuarioTableros(me), hoy) });
  } catch (err) {
    return respuestaDeError(err);
  }
}
