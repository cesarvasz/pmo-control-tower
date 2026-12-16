// src/app/api/push/prueba/route.ts
// POST: manda un aviso de prueba a los navegadores de quien llama (botón «Probar» del menú ⋯ → «Avisos»).

import { NextResponse } from "next/server";
import { requireSession } from "@/lib/users";
import { apiError } from "@/lib/api-errors";
import { avisarA } from "@/lib/push";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const me = await requireSession(request.headers.get("authorization"));
    const enviados = await avisarA([me.email], {
      titulo: "Avisos activados",
      cuerpo: "Así te llegarán las fechas por aprobar, las respuestas a tus solicitudes y tu turno en la Reunión Diaria.",
      url: "/",
      etiqueta: "prueba",
    });
    return NextResponse.json({ enviados });
  } catch (err) {
    return apiError(err);
  }
}
