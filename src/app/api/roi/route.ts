// src/app/api/roi/route.ts
// GET: bitácora ROI (Google Sheets vía Apps Script, fuente independiente del
// resto del dashboard). Requiere el permiso de la página "roi".

import { NextResponse } from "next/server";
import { requirePage } from "@/lib/users";
import { pideFresco, roi003CopiaConCache } from "@/lib/roiConCache";
import { apiError } from "@/lib/api-errors";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    await requirePage(request.headers.get("authorization"), "roi");
    const { rows, generado, payload } = await roi003CopiaConCache(pideFresco(request));
    // Codificada (el navegador la decodifica con lib/roiCodec): ~5 MB en vez de ~26 MB de filas, lo que más pesaba en datos móviles.
    return NextResponse.json(payload ? { payload, generado } : { rows, generado });
  } catch (err) {
    return apiError(err);
  }
}
