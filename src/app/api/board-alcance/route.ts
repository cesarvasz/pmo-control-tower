// src/app/api/board-alcance/route.ts
// POST /api/board-alcance — guarda (o borra) el texto de "Alcance" de un
// proyecto, para su Status Card.
// Autorización: quien puede «Editar valores» en el tablero del proyecto (Admin y
// su PM; ver features/tableros/datos/status-card.ts), igual que /api/atraso-detalle.
// Body: { boardId, alcance }. alcance vacío → borra el documento.

import { NextResponse } from "next/server";
import { requireSession } from "@/lib/users";
import { exigirEditarStatusCard } from "@/features/tableros/datos/status-card";
import { saveBoardAlcance, deleteBoardAlcance } from "@/lib/store";
import { apiError } from "@/lib/api-errors";

export const dynamic = "force-dynamic";

const MAX_LEN = 600;

export async function POST(request: Request) {
  try {
    const authHeader = request.headers.get("authorization");
    const me = await requireSession(authHeader);
    const body = (await request.json().catch(() => null)) as { boardId?: unknown; alcance?: unknown } | null;

    const boardId = body?.boardId;
    if (typeof boardId !== "string" || !boardId)
      return NextResponse.json({ error: "boardId requerido" }, { status: 400 });
    await exigirEditarStatusCard(me, boardId);

    const alcance = typeof body?.alcance === "string" ? body.alcance.trim().slice(0, MAX_LEN) : "";

    if (!alcance) {
      await deleteBoardAlcance(boardId);
      return NextResponse.json({ ok: true, boardId, alcance: null });
    }

    await saveBoardAlcance(boardId, alcance, me.email);
    return NextResponse.json({ ok: true, boardId, alcance });
  } catch (err) {
    return apiError(err);
  }
}
