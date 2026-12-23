// src/app/api/backups/route.ts
// Backup de PM por proyecto o por iniciativa (2026-12-23; antes /api/iniciativas/backups, general por PM). Entra quien tiene Tableros
// (tableros_ver).
// GET → { pms, tableros (proyecto → backup), elementos (iniciativa → backup), yo (mi persona), esAdmin, pmDe (mis proyectos) }
// PUT { tableroId | elementoId, backup: personaId | null } → deja (o quita) el backup de ese proyecto o esa iniciativa. Lo cambia el PM
//     de eso o un Admin. El backup ve y edita eso como el PM (motor de permisos); no cambia quién es el PM ni a quién se le miden.

import { NextResponse } from "next/server";
import { requireSession } from "@/lib/users";
import type { AppUser } from "@/lib/permissions";
import { usuarioTableros } from "@/features/tableros/datos/puerta";
import { tieneAccionTableros } from "@/features/tableros/dominio/acciones";
import { guardarBackup, leerBackups, leerObjetivo, listarPms } from "@/features/tableros/datos/backups-pm";
import {
  puedeAsignarBackupIniciativa, puedeAsignarBackupTablero, validarBackup, type ObjetivoBackup,
} from "@/features/tableros/dominio/backups-pm";
import { ErrorTablero, respuestaDeError } from "@/features/tableros/datos/errores";

export const dynamic = "force-dynamic";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function entrar(request: Request): Promise<AppUser> {
  const me = await requireSession(request.headers.get("authorization"));
  if (!tieneAccionTableros(me.permissions, "tableros_ver")) throw new Error("forbidden");
  return me;
}

export async function GET(request: Request) {
  try {
    const me = await entrar(request);
    const [u, datos] = await Promise.all([usuarioTableros(me), leerBackups()]);
    return NextResponse.json({ ...datos, yo: u.personaId, esAdmin: u.esAdmin, pmDe: u.esAdmin ? [] : u.pmDe ?? [] });
  } catch (err) {
    return respuestaDeError(err);
  }
}

export async function PUT(request: Request) {
  try {
    const me = await entrar(request);
    const body = (await request.json().catch(() => null)) as { tableroId?: unknown; elementoId?: unknown; backup?: unknown } | null;
    const tableroId = typeof body?.tableroId === "string" ? body.tableroId : "";
    const elementoId = typeof body?.elementoId === "string" ? body.elementoId : "";
    if (!!tableroId === !!elementoId || !UUID_RE.test(tableroId || elementoId)) throw new ErrorTablero(400, "Falta el proyecto o la iniciativa");
    const objetivo: ObjetivoBackup = tableroId ? { tipo: "tablero", id: tableroId } : { tipo: "elemento", id: elementoId };

    const [u, pms, { responsables }] = await Promise.all([usuarioTableros(me), listarPms(), leerObjetivo(objetivo)]);
    const puede = objetivo.tipo === "tablero" ? puedeAsignarBackupTablero(u, objetivo.id) : puedeAsignarBackupIniciativa(u, responsables);
    if (!puede) throw new ErrorTablero(403, "Solo el PM (o un Admin) elige el backup");
    // El PM no es su propio backup: en una iniciativa, sus responsables; en un proyecto, quien lo pide si es su PM.
    const excluir = objetivo.tipo === "elemento" ? responsables : u.pmDe?.includes(objetivo.id) && u.personaId ? [u.personaId] : [];
    let backup: string | null;
    try { backup = validarBackup(body?.backup, pms, excluir); }
    catch (e) { throw new ErrorTablero(400, e instanceof Error ? e.message : "Backup inválido"); }
    await guardarBackup(objetivo, backup, me.email);
    return NextResponse.json({ ...(objetivo.tipo === "tablero" ? { tableroId } : { elementoId }), backup });
  } catch (err) {
    return respuestaDeError(err);
  }
}
