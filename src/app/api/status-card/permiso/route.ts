// GET /api/status-card/permiso?board=<id> — ¿quien pregunta puede editar el Status Card de ese proyecto (Alcance, responsable y
// motivo de cada atraso)? La ventana del Status Card lo usa para mostrar o no los campos editables; las rutas que guardan
// (/api/board-alcance, /api/atraso-detalle) revisan lo mismo por su cuenta.

import { NextResponse } from "next/server";
import { requireSession } from "@/lib/users";
import { apiError } from "@/lib/api-errors";
import { puedeEditarStatusCard } from "@/features/tableros/datos/status-card";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const me = await requireSession(request.headers.get("authorization"));
    const board = new URL(request.url).searchParams.get("board");
    if (!board) return NextResponse.json({ error: "board requerido" }, { status: 400 });
    return NextResponse.json({ editar: await puedeEditarStatusCard(me, board) });
  } catch (err) {
    return apiError(err);
  }
}
