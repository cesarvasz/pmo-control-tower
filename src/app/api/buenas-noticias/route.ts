// src/app/api/buenas-noticias/route.ts
// Suplentes de «Buenas noticias» (Reunión Diaria; antes en la portada). La rotación se calcula en el cliente (lib/buenasNoticias.ts); aquí solo se
// guardan los cambios por semana.
// GET: cualquier usuario autenticado. POST { semana: "YYYY-MM-DD" (lunes), nombre: string | null }: requiere acceso a la
// página "reunion-diaria", donde está el botón desde el 2026-12-30 (antes "overview"); nombre null = volver al original.

import { NextResponse } from "next/server";
import { requirePage, requireSession } from "@/lib/users";
import { getBuenasNoticiasSuplentes, setBuenasNoticiasSuplente } from "@/lib/store";
import { NOMBRES_BUENAS_NOTICIAS } from "@/lib/buenasNoticias";
import { apiError } from "@/lib/api-errors";

export const dynamic = "force-dynamic";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export async function GET(request: Request) {
  try {
    await requireSession(request.headers.get("authorization"));
    return NextResponse.json({ suplentes: await getBuenasNoticiasSuplentes() });
  } catch (err) {
    return apiError(err);
  }
}

export async function POST(request: Request) {
  try {
    const me = await requirePage(request.headers.get("authorization"), "reunion-diaria");
    const body = (await request.json().catch(() => null)) as { semana?: unknown; nombre?: unknown } | null;
    const { semana, nombre } = body ?? {};
    if (typeof semana !== "string" || !DATE_RE.test(semana))
      return NextResponse.json({ error: "semana requerida en formato YYYY-MM-DD" }, { status: 400 });
    if (nombre !== null && !(typeof nombre === "string" && (NOMBRES_BUENAS_NOTICIAS as readonly string[]).includes(nombre)))
      return NextResponse.json({ error: "nombre inválido" }, { status: 400 });
    return NextResponse.json({ suplentes: await setBuenasNoticiasSuplente(semana, nombre, me.email) });
  } catch (err) {
    return apiError(err);
  }
}
