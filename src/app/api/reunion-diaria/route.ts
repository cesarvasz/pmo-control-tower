// src/app/api/reunion-diaria/route.ts
// Reunión Diaria PMO (/reunion-diaria). El informe se arma en el cliente con los datos del dashboard
// (lib/reunionDiaria.ts); aquí solo se guarda lo que escribe el PMO y la foto del día al cerrar.
//
// GET ?fecha=YYYY-MM-DD — página "reunion-diaria": el día (backup de quien informa, buenas noticias, foto si
//   se cerró), los backups de la semana de esa fecha, las filas vivas + las completadas en los 30 días previos
//   (historial), los Planes de Acción de los atascos automáticos, las reuniones cerradas y si el usuario puede editar.
// POST { accion, ... } — acción edit_reunion_diaria:
//   · "dia"         { fecha, informa?, buenasNoticias? }   informa = backup de ese día ("" = lo quita)
//   · "cerrar"      { fecha, informe }            → guarda la foto (reemplaza si ya estaba cerrada)
//   · "crear"       { tipo, datos }               → prioridad | atasco
//   · "editar"      { id, datos }
//   · "completar"   { id, completado: boolean }   → sale de la lista desde hoy (queda en el historial), o reabrir
//   · "eliminar"    { id }                        → la borra del todo
//   · "mover"       { id, direccion: -1 | 1 }
//   · "plan-atasco" { boardId, plan }             → Plan de Acción de un atasco automático ("" = el que sugiere la app)

import { NextResponse } from "next/server";
import { requireAction, requirePage } from "@/lib/users";
import {
  cerrarReunionDia, completarReunionItem, crearReunionItem, editarReunionItem, eliminarReunionItem, getReunionBackups,
  getPlanesAtasco, getReunionDia, getReunionItems, getReunionesCerradas, guardarPlanAtasco, guardarReunionDia, moverReunionItem,
} from "@/lib/store";
import { mondayOfWeek, parseYMD, ymd } from "@/lib/business";
import { esInformeValido, TIPOS_ITEM, validarDatos, type TipoItem } from "@/lib/reunionDiaria";
import { apiError } from "@/lib/api-errors";

export const dynamic = "force-dynamic";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MAX_INFORME = 900_000; // bytes de JSON — un informe real pesa unas decenas de KB
/** Cuántos días hacia atrás se trae lo completado (el historial que se ve en la página; en la base queda todo). */
const DIAS_HISTORIAL = 30;

const malo = (error: string) => NextResponse.json({ error }, { status: 400 });

export async function GET(request: Request) {
  try {
    const me = await requirePage(request.headers.get("authorization"), "reunion-diaria");
    const fecha = new URL(request.url).searchParams.get("fecha") ?? "";
    if (!DATE_RE.test(fecha)) return malo("fecha requerida en formato YYYY-MM-DD");
    // Inicio del día en Guatemala (UTC-6, sin horario de verano), DIAS_HISTORIAL días antes: lo completado
    // desde entonces forma el historial.
    const desde = new Date(`${fecha}T00:00:00-06:00`);
    desde.setUTCDate(desde.getUTCDate() - DIAS_HISTORIAL);
    const desdeIso = desde.toISOString();
    // Lunes a domingo de la semana de `fecha` (los backups de «Quien lo informa»).
    const lunes = mondayOfWeek(parseYMD(fecha) ?? new Date());
    const domingo = new Date(lunes); domingo.setDate(domingo.getDate() + 6);
    const [dia, items, cerradas, backups, planesAtasco] = await Promise.all([
      getReunionDia(fecha), getReunionItems(desdeIso), getReunionesCerradas(), getReunionBackups(ymd(lunes), ymd(domingo)), getPlanesAtasco(),
    ]);
    return NextResponse.json({ dia, items, cerradas, backups, planesAtasco, puedeEditar: !!me.permissions.actions.edit_reunion_diaria });
  } catch (err) {
    return apiError(err);
  }
}

export async function POST(request: Request) {
  try {
    const me = await requireAction(request.headers.get("authorization"), "edit_reunion_diaria");
    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body) return malo("cuerpo JSON requerido");
    const { accion } = body;

    if (accion === "dia" || accion === "cerrar") {
      const fecha = body.fecha;
      if (typeof fecha !== "string" || !DATE_RE.test(fecha)) return malo("fecha requerida en formato YYYY-MM-DD");
      if (accion === "dia") {
        const cambios: { informa?: string; buenasNoticias?: string } = {};
        if (typeof body.informa === "string") cambios.informa = body.informa.trim().slice(0, 120);
        if (typeof body.buenasNoticias === "string") cambios.buenasNoticias = body.buenasNoticias.slice(0, 4000);
        return NextResponse.json({ dia: await guardarReunionDia(fecha, cambios, me.email) });
      }
      const informe = body.informe;
      if (!esInformeValido(informe, fecha) || JSON.stringify(informe).length > MAX_INFORME) throw new Error("reunion-diaria-informe-invalido");
      return NextResponse.json({ dia: await cerrarReunionDia(fecha, informe, me.email) });
    }

    if (accion === "crear") {
      const tipo = body.tipo;
      if (typeof tipo !== "string" || !(TIPOS_ITEM as readonly string[]).includes(tipo)) return malo("tipo inválido");
      const datos = validarDatos(tipo as TipoItem, body.datos);
      return NextResponse.json({ item: await crearReunionItem(tipo as TipoItem, datos, me.email) });
    }

    if (accion === "plan-atasco") {
      const boardId = body.boardId;
      if (typeof boardId !== "string" || !boardId.trim() || boardId.length > 120) return malo("boardId requerido");
      if (body.plan !== undefined && typeof body.plan !== "string") return malo("plan debe ser texto");
      return NextResponse.json({ plan: await guardarPlanAtasco(boardId.trim(), body.plan ?? "", me.email) });
    }

    const id = body.id;
    if (typeof id !== "string" || !id) return malo("id requerido");
    if (accion === "editar") return NextResponse.json({ item: await editarReunionItem(id, body.datos, me.email) });
    if (accion === "completar") {
      if (typeof body.completado !== "boolean") return malo("completado debe ser true o false");
      await completarReunionItem(id, body.completado, me.email);
      return NextResponse.json({ ok: true });
    }
    if (accion === "eliminar") {
      await eliminarReunionItem(id);
      return NextResponse.json({ ok: true });
    }
    if (accion === "mover") {
      if (body.direccion !== -1 && body.direccion !== 1) return malo("direccion debe ser -1 o 1");
      await moverReunionItem(id, body.direccion, me.email);
      return NextResponse.json({ ok: true });
    }
    return malo("accion inválida");
  } catch (err) {
    return apiError(err);
  }
}
