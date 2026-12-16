// src/app/api/push/prueba/route.ts
// POST: manda un aviso de prueba a los navegadores de quien llama (botón «Probar» del menú ⋯ → «Avisos»).
// Body opcional { esperarS }: lo manda esos segundos DESPUÉS de responder. En iPhone los avisos no se muestran mientras la
// app está abierta en pantalla, y al tocar «Probar» lo está: así da tiempo de salir a la pantalla de inicio.

import { after, NextResponse } from "next/server";
import { requireSession } from "@/lib/users";
import { apiError } from "@/lib/api-errors";
import { avisarA } from "@/lib/push";
import type { AvisoPush } from "@/lib/avisosPush";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const MAX_ESPERA_S = 20;

const PRUEBA: AvisoPush = {
  titulo: "Avisos activados",
  cuerpo: "Así te llegarán las fechas por aprobar, las respuestas a tus solicitudes y tu turno en la Reunión Diaria.",
  url: "/",
  etiqueta: "prueba",
};

export async function POST(request: Request) {
  try {
    const me = await requireSession(request.headers.get("authorization"));
    const pedido = (await request.json().catch(() => ({}))) as { esperarS?: unknown };
    const esperarS = Math.min(MAX_ESPERA_S, Math.max(0, Math.round(Number(pedido.esperarS) || 0)));
    if (esperarS > 0) {
      after(async () => {
        await new Promise((r) => setTimeout(r, esperarS * 1000));
        await avisarA([me.email], PRUEBA);
      });
      return NextResponse.json({ programado: true, enSegundos: esperarS });
    }
    return NextResponse.json({ enviados: await avisarA([me.email], PRUEBA) });
  } catch (err) {
    return apiError(err);
  }
}
