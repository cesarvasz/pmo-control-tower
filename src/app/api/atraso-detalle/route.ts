// src/app/api/atraso-detalle/route.ts
// POST /api/atraso-detalle — guarda (o borra) el reparto de días / motivo de un
// atraso, para la tabla "Atrasos" del Status Card del proyecto.
// Autorización: quien puede «Editar valores» en el tablero del proyecto (Admin y
// su PM; ver features/tableros/datos/status-card.ts), y el item tiene que ser de
// ese proyecto.
// Body: { boardId, itemId, reparto: [{dias, resp}], motivo }. reparto vacío + motivo
// vacío → borra el documento.

import { NextResponse } from "next/server";
import { requireSession } from "@/lib/users";
import { exigirEditarStatusCard, itemEsDelProyecto } from "@/features/tableros/datos/status-card";
import { saveAtrasoDetalle, deleteAtrasoDetalle } from "@/lib/store";
import { isAtrasoResp } from "@/lib/delay";
import { apiError } from "@/lib/api-errors";
import type { AtrasoReparto } from "@/types";

export const dynamic = "force-dynamic";

const MAX_LEN = 500;
const MAX_TRAMOS = 12;

/** Sanea el `reparto` del body: tramos con `dias` entero ≥ 0, `resp` en el
 *  catálogo ATRASO_RESPONSABLES y `actual` opcional (a lo sumo UN tramo
 *  marcado — si el body trae varios, solo se respeta el primero). Descarta lo
 *  inválido, tope MAX_TRAMOS. */
function parseReparto(v: unknown): AtrasoReparto[] {
  if (!Array.isArray(v)) return [];
  const out: AtrasoReparto[] = [];
  let actualUsed = false;
  for (const el of v) {
    if (!el || typeof el !== "object") continue;
    const dias = Math.floor(Number((el as { dias?: unknown }).dias));
    const resp = (el as { resp?: unknown }).resp;
    if (!Number.isFinite(dias) || dias < 0 || dias > 9999) continue;
    if (!isAtrasoResp(resp)) continue;
    const actual = (el as { actual?: unknown }).actual === true && !actualUsed;
    if (actual) actualUsed = true;
    out.push(actual ? { dias, resp, actual } : { dias, resp });
    if (out.length >= MAX_TRAMOS) break;
  }
  return out;
}

export async function POST(request: Request) {
  try {
    const authHeader = request.headers.get("authorization");
    const me = await requireSession(authHeader);

    const body = (await request.json().catch(() => null)) as
      | { boardId?: unknown; itemId?: unknown; reparto?: unknown; motivo?: unknown }
      | null;

    const itemId = body?.itemId;
    if (typeof itemId !== "string" || !itemId)
      return NextResponse.json({ error: "itemId requerido" }, { status: 400 });
    const boardId = body?.boardId;
    if (typeof boardId !== "string" || !boardId)
      return NextResponse.json({ error: "boardId requerido" }, { status: 400 });
    await exigirEditarStatusCard(me, boardId);
    if (!(await itemEsDelProyecto(itemId, boardId)))
      return NextResponse.json({ error: "Ese atraso no es de este proyecto" }, { status: 400 });

    const reparto = parseReparto(body?.reparto);
    const motivo = typeof body?.motivo === "string" ? body.motivo.trim().slice(0, MAX_LEN) : "";

    if (reparto.length === 0 && !motivo) {
      await deleteAtrasoDetalle(itemId);
      return NextResponse.json({ ok: true, itemId, reparto: [], motivo: null });
    }

    await saveAtrasoDetalle(itemId, reparto, motivo, me.email);
    return NextResponse.json({ ok: true, itemId, reparto, motivo });
  } catch (err) {
    return apiError(err);
  }
}
