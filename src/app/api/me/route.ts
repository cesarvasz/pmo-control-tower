// src/app/api/me/route.ts
// Perfil del usuario actual (rol + permisos efectivos). Crea el doc si no existe.

import { NextResponse } from "next/server";
import { verifyRequest } from "@/lib/auth-server";
import { getMe } from "@/lib/users";
import { sinCacheSiFresco } from "@/lib/groups";
import { apiError } from "@/lib/api-errors";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const v = await verifyRequest(request.headers.get("authorization"));
    sinCacheSiFresco(request); // ?fresco=1: la recarga por un aviso en vivo ve el rol recién cambiado
    return NextResponse.json(await getMe(v));
  } catch (err) {
    return apiError(err);
  }
}
