// src/app/api/iniciativas/backups/route.ts
// Backup de PM (2026-12-21), desde «Gestión de Iniciativas». Entra quien tiene esa página (o Tableros completo).
// GET → { pms, backups (pm → [backups]), yo (mi persona), esAdmin }
// PUT { pmPersonaId, backups: string[] } → deja esa lista de backups. Un PM cambia solo los suyos; un Admin, los de cualquier PM.
// El backup ve y edita todas las iniciativas del PM (motor de permisos, cubreA); no cambia quién es el PM ni a quién se le miden.

import { NextResponse } from "next/server";
import { requireSession } from "@/lib/users";
import type { AppUser } from "@/lib/permissions";
import { PAGINA_GESTION_INICIATIVAS, usuarioTableros } from "@/features/tableros/datos/puerta";
import { tieneAccionTableros } from "@/features/tableros/dominio/acciones";
import { guardarBackups, leerBackups } from "@/features/tableros/datos/backups-pm";
import { puedeElegirBackups, validarBackups } from "@/features/tableros/dominio/backups-pm";
import { ErrorTablero, respuestaDeError } from "@/features/tableros/datos/errores";

export const dynamic = "force-dynamic";

async function entrar(request: Request): Promise<AppUser> {
  const me = await requireSession(request.headers.get("authorization"));
  if (!me.permissions.pages?.[PAGINA_GESTION_INICIATIVAS] && !tieneAccionTableros(me.permissions, "tableros_ver")) throw new Error("forbidden");
  return me;
}

export async function GET(request: Request) {
  try {
    const me = await entrar(request);
    const [u, datos] = await Promise.all([usuarioTableros(me), leerBackups()]);
    return NextResponse.json({ ...datos, yo: u.personaId, esAdmin: u.esAdmin });
  } catch (err) {
    return respuestaDeError(err);
  }
}

export async function PUT(request: Request) {
  try {
    const me = await entrar(request);
    const body = (await request.json().catch(() => null)) as { pmPersonaId?: unknown; backups?: unknown } | null;
    const pmPersonaId = typeof body?.pmPersonaId === "string" ? body.pmPersonaId : "";
    if (!pmPersonaId) throw new ErrorTablero(400, "Falta el PM");
    const [u, { pms }] = await Promise.all([usuarioTableros(me), leerBackups()]);
    if (!puedeElegirBackups(u, pmPersonaId, pms)) throw new ErrorTablero(403, "Solo el PM (o un Admin) elige sus backups");
    let pedidos: string[];
    try { pedidos = validarBackups(pmPersonaId, body?.backups, pms); }
    catch (e) { throw new ErrorTablero(400, e instanceof Error ? e.message : "Backups inválidos"); }
    const backups = await guardarBackups(pmPersonaId, pedidos, me.email);
    return NextResponse.json({ pmPersonaId, backups });
  } catch (err) {
    return respuestaDeError(err);
  }
}
