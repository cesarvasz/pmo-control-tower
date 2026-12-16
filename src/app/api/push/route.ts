// src/app/api/push/route.ts
// Avisos push (fase 5 de la app móvil) — la suscripción del navegador de quien llama (menú ⋯ → «Avisos»):
//  · GET    la llave pública VAPID (null = los avisos no están configurados en este servidor).
//  · POST   { suscripcion } guarda la de este navegador a nombre de la cuenta.
//  · DELETE { endpoint }    la quita (solo si es de esta cuenta).
// Qué avisos llegan y cuándo: lib/avisosPush.ts.

import { NextResponse } from "next/server";
import { requireSession } from "@/lib/users";
import { apiError } from "@/lib/api-errors";
import { borrarSuscripcion, clavePublicaPush, esSuscripcion, guardarSuscripcion } from "@/lib/push";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    await requireSession(request.headers.get("authorization"));
    return NextResponse.json({ clavePublica: clavePublicaPush() });
  } catch (err) {
    return apiError(err);
  }
}

export async function POST(request: Request) {
  try {
    const me = await requireSession(request.headers.get("authorization"));
    if (!clavePublicaPush()) return NextResponse.json({ error: "Los avisos no están configurados en este servidor" }, { status: 503 });
    const body = (await request.json().catch(() => null)) as { suscripcion?: unknown } | null;
    if (!esSuscripcion(body?.suscripcion)) return NextResponse.json({ error: "Falta la suscripción del navegador" }, { status: 400 });
    await guardarSuscripcion(me.email, body.suscripcion, request.headers.get("user-agent"));
    return NextResponse.json({ ok: true });
  } catch (err) {
    return apiError(err);
  }
}

export async function DELETE(request: Request) {
  try {
    const me = await requireSession(request.headers.get("authorization"));
    const body = (await request.json().catch(() => null)) as { endpoint?: unknown } | null;
    if (typeof body?.endpoint !== "string" || !body.endpoint) return NextResponse.json({ error: "Falta el endpoint" }, { status: 400 });
    await borrarSuscripcion(me.email, body.endpoint);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return apiError(err);
  }
}
