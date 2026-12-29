// src/app/api/cpm/route.ts
// GET → qué proyectos (y qué entregables de cada uno) ve el usuario en /cpm (features/tableros/datos/cpm.ts). Entra quien tiene la
// página «cpm».

import { NextResponse } from "next/server";
import { requirePage } from "@/lib/users";
import { apiError } from "@/lib/api-errors";
import { alcanceCpm } from "@/features/tableros/datos/cpm";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const me = await requirePage(request.headers.get("authorization"), "cpm");
    return NextResponse.json(await alcanceCpm(me));
  } catch (err) {
    return apiError(err);
  }
}
