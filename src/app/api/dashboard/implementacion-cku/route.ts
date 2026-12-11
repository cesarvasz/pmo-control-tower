// src/app/api/dashboard/implementacion-cku/route.ts
// GET: Implementación resumida para el Beneficio del CKU que la lleva en /players (ver
// resumenImplementacionCku en lib/implementaciones.ts): la meta mensual, el % a alcanzar de
// cada mes y el Profit por mes. Mismo esquema de auth que /api/dashboard/confirmacion-roi
// (solo sesión válida, sin el permiso de página "roi"): expone números agregados, no las
// filas crudas, que sí lo requieren en /api/roi/implementacion.

import { NextResponse } from "next/server";
import { requireSession } from "@/lib/users";
import { getMetasImplementacion } from "@/lib/store";
import { implementacionConCache } from "@/lib/roiConCache";
import { resumenImplementacionCku } from "@/lib/implementaciones";
import { apiError } from "@/lib/api-errors";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    await requireSession(request.headers.get("authorization"));
    // Las filas de la hoja salen de la copia (Apps Script lento); las metas, de la base al momento (se editan en la app).
    const [{ rows }, { metas, objetivos }] = await Promise.all([implementacionConCache(), getMetasImplementacion()]);
    return NextResponse.json(resumenImplementacionCku(rows, metas, objetivos));
  } catch (err) {
    return apiError(err);
  }
}
