// src/lib/statusActividades.ts
// Las actividades (subitems) de un entregable de la Fase 3 como filas del Gantt del Status Card (indent 2), para
// mostrarlas al expandir el entregable en pantalla: nombre, su estado (el status del tablero, ver estadoCpm)
// y su propia barra de tiempo. Módulo PURO.

import { estaFueraDeMedicion } from "@/lib/proj";
import { responsablesDe } from "@/lib/responsablesCku";
import type { StatusPhase } from "@/lib/statusReportData";
import type { ProjItem, ProjSubitem } from "@/types";

const ymd = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/**
 * El estado que el CPM muestra de un entregable o de una actividad: el MISMO status del tablero (2026-12-30, pedido del usuario:
 * «debe coincidir»), en las palabras del CPM. Done → Completada · Working on it → En curso · Future Steps o vacío → A futuro ·
 * Stuck → Atrasada. Lo que está fuera de medición (On Hold, No Viable, Out Of Scope) y cualquier otra etiqueta salen con su texto,
 * en gris. Lo único que no viene del status (propuesta mía, igual que antes): lo abierto con la fecha límite ya vencida se pinta
 * en rojo y dice «· vencida» junto a su status. Sin distinguir mayúsculas («Working On It» de las plantillas de la app).
 */
export function estadoCpm(status: string | null | undefined, limite: Date | null, now: number): Pick<StatusPhase, "status" | "state"> {
  const texto = (status ?? "").trim();
  const k = texto.toLowerCase();
  if (k === "done") return { status: "done", state: "Completada" };
  if (k.startsWith("stuck")) return { status: "late", state: "Atrasada" };
  if (estaFueraDeMedicion(texto)) return { status: "pending", state: texto };
  const base: Pick<StatusPhase, "status" | "state"> = k === "working on it" ? { status: "current", state: "En curso" }
    : k === "" || k === "future steps" ? { status: "future", state: "A futuro" }
    : { status: "pending", state: texto };
  // Vencida = su límite es ANTES de hoy (el día del límite todavía está a tiempo).
  const hoy = new Date(now);
  hoy.setHours(0, 0, 0, 0);
  return limite && limite.getTime() < hoy.getTime() ? { status: "late", state: `${base.state} · vencida` } : base;
}

/** El estado de una actividad en el CPM: su status del tablero (ver estadoCpm). */
export function estadoActividad(s: ProjSubitem, now: number): Pick<StatusPhase, "status" | "state"> {
  return estadoCpm(s.status, s.deadline, now);
}

/** Una fila por actividad. Con inicio y límite (inicio < límite) lleva barra; con solo límite, un rombo; sin fechas,
 *  solo su nombre y estado. Cada una con su Responsible (`ckus` marca los CKU, ver lib/responsablesCku.ts). */
export function actividadesComoFases(item: ProjItem | undefined, now: number, ckus?: ReadonlySet<string>): StatusPhase[] {
  return (item?.subitems ?? []).map((s): StatusPhase => {
    const base: StatusPhase = {
      name: s.name, ...estadoActividad(s, now), indent: 2, bold: false, responsables: responsablesDe(s.responsible, ckus),
    };
    const fin = s.deadline;
    if (fin && s.startDate && s.startDate.getTime() < fin.getTime()) {
      return { ...base, start: ymd(s.startDate), due: ymd(fin), progress: s.status === "Done" ? 1 : 0 };
    }
    return fin ? { ...base, milestone: ymd(fin) } : base;
  });
}

/** ¿El entregable de la Fase 3 lleva acordeón con sus actividades? Un nombre que empieza con «HITO» es un hito y no lo
 *  lleva; uno que empieza con «E» (E1, E-02…) sí, y los que no cumplen ninguna de las dos reglas también. */
export function tieneAcordeon(nombre: string): boolean {
  return !/^\s*HITO(?![a-záéíóúñ])/i.test(nombre);
}
