// src/app/api/prioridades/acuerdos/alertas/route.ts
// Acuerdos vencidos de Prioridades GG para la campanita (2026-12-29, pedido del usuario: «avisa por la campanita al responsable del
// acuerdo vencido»). Cualquiera con sesión ve SOLO los suyos: los acuerdos «en curso» con la fecha ya pasada de los que es el
// responsable (su persona del directorio). Los de Gerencia General no tienen persona: no avisan a nadie. Si la prioridad no es
// de las que ve (no es su Sponsor y no ve todas), el aviso llega igual pero sin enlace (puedeAbrir = false).
//  GET ?hoy=AAAA-MM-DD → { alertas }

import { NextResponse } from "next/server";
import { requireSession } from "@/lib/users";
import { usuarioTableros } from "@/features/tableros/datos/puerta";
import { alertasAcuerdos } from "@/features/tableros/datos/acuerdos";
import { alcancePrioridades, sponsorsDePrioridades } from "@/features/tableros/datos/prioridades";
import { veLaPrioridad } from "@/features/tableros/dominio/prioridades";
import { ErrorTablero, respuestaDeError } from "@/features/tableros/datos/errores";
import { esUuid } from "@/features/tableros/dominio/minutas";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const me = await requireSession(request.headers.get("authorization"));
    const hoy = new URL(request.url).searchParams.get("hoy") ?? "";
    if (!/^\d{4}-\d{2}-\d{2}$/.test(hoy)) throw new ErrorTablero(400, "Falta la fecha de hoy (AAAA-MM-DD)");
    const { personaId } = await usuarioTableros(me);
    const alertas = await alertasAcuerdos(esUuid(personaId) ? personaId : null, hoy);
    if (!alertas.length) return NextResponse.json({ alertas: [] });
    const alcance = await alcancePrioridades(me);
    const sponsors = alcance.todas ? null : await sponsorsDePrioridades();
    return NextResponse.json({
      alertas: alertas.map((a) => ({ ...a, puedeAbrir: !sponsors || veLaPrioridad(alcance, { sponsorIds: sponsors(a.prioridadId) }) })),
    });
  } catch (err) {
    return respuestaDeError(err);
  }
}
