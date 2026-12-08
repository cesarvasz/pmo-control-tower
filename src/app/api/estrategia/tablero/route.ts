// src/app/api/estrategia/tablero/route.ts
// GET → { id } del tablero de Estrategia, para la página «Estrategia». Entra quien tiene esa página (o Tableros completo);
// lo que ve y edita adentro lo decide el motor de permisos del tablero.

import { NextResponse } from "next/server";
import { requireSession } from "@/lib/users";
import { apiError } from "@/lib/api-errors";
import { PAGINA_ESTRATEGIA } from "@/features/tableros/datos/puerta";
import { tieneAccionTableros } from "@/features/tableros/dominio/acciones";
import { tableroDeEstrategia } from "@/features/tableros/datos/estrategia-app";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const me = await requireSession(request.headers.get("authorization"));
    if (!me.permissions.pages?.[PAGINA_ESTRATEGIA] && !tieneAccionTableros(me.permissions, "tableros_ver")) throw new Error("forbidden");
    const id = await tableroDeEstrategia();
    if (!id) return NextResponse.json({ error: "No hay un tablero de Estrategia" }, { status: 404 });
    return NextResponse.json({ id });
  } catch (err) {
    return apiError(err);
  }
}
