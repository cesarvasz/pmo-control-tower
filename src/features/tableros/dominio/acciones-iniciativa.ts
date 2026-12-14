// Acciones de una iniciativa que se COMPLETAN a mano (botón «✓ Completar» de la flecha amarilla del timeline): la Meeting 1, la
// Meeting 2, el Plan Futuro y Sin Beneficio Definido. Al completarla se anota fecha y hora y se elige la SIGUIENTE acción; la iniciativa pasa a la etapa de esa acción
// (la columna Status sigue siendo la etapa de la que dependen el plazo, el On/Off Track y el EVM).
// Lógica PURA: la usan el servidor (operación «iniciativa.completar») y el pop-up.

import { addBusinessDays, parseYMD, ymd } from "@/lib/business";
import { claseDeAprobacion, esAprobadaSinClase, ESPERA_MAX_CORREOS, STATUS_APROBADA, STATUS_NO_APROBADA, STATUS_REGRESADA } from "@/lib/ini";
import { claveNombre } from "./personas";

/** Las acciones que se completan con el botón. «Regresada» = una iniciativa que un Admin regresó al PM: lo único que se hace es volver a aprobarla. */
export const ACCIONES_COMPLETABLES = ["Meeting 1", "Meeting 2", "Plan Futuro", "Sin Beneficio Definido", "Regresada"] as const;
export type AccionCompletable = (typeof ACCIONES_COMPLETABLES)[number];
export const esAccionCompletable = (v: unknown): v is AccionCompletable => (ACCIONES_COMPLETABLES as readonly unknown[]).includes(v);

/** Todas las acciones que pueden venir después, en el orden en que se ofrecen. */
export const SIGUIENTES_ACCIONES = ["Meeting 2", "Plan Futuro", "Sin Beneficio Definido", "Aprobada"] as const;
export type SiguienteAccion = (typeof SIGUIENTES_ACCIONES)[number];
export const CLASES_APROBADA = ["A", "B", "C"] as const;
export type ClaseAprobada = (typeof CLASES_APROBADA)[number];

/** Lo que se elige al completar: una siguiente acción o, en Sin Beneficio Definido, «Completar» a secas (se cierra sin aprobar, sin más acciones). */
export const OPCION_COMPLETAR = "Completar" as const;
export type OpcionCompletar = SiguienteAccion | typeof OPCION_COMPLETAR;

export const esSiguienteAccion = (v: unknown): v is SiguienteAccion => (SIGUIENTES_ACCIONES as readonly unknown[]).includes(v);
export const esClaseAprobada = (v: unknown): v is ClaseAprobada => (CLASES_APROBADA as readonly unknown[]).includes(v);

/** Lo que se puede elegir al completar una acción: tras la Meeting 1, las cuatro; tras la Meeting 2, sin repetir la Meeting 2;
 *  tras el Plan Futuro, solo Sin Beneficio Definido o Aprobada; en Sin Beneficio Definido, «Completar» (cerrarla) o Aprobada. */
export function siguientesDe(accion: AccionCompletable): OpcionCompletar[] {
  if (accion === "Regresada") return ["Aprobada"];
  if (accion === "Sin Beneficio Definido") return [OPCION_COMPLETAR, "Aprobada"];
  if (accion === "Plan Futuro") return ["Sin Beneficio Definido", "Aprobada"];
  return accion === "Meeting 2" ? SIGUIENTES_ACCIONES.filter((a) => a !== "Meeting 2") : [...SIGUIENTES_ACCIONES];
}

/** En qué etapa (texto del Status) está la iniciativa mientras la acción está pendiente: la Meeting 1 se completa estando en
 *  New; la Meeting 2, estando en «Meeting 1» (el status lleva el nombre de la última reunión hecha); el Plan Futuro, en «Plan Futuro»;
 *  Sin Beneficio Definido, en «Sin Valor Def»; una regresada, en «Regresada». */
export const ETAPA_PENDIENTE: Record<AccionCompletable, string> = { "Meeting 1": "New", "Meeting 2": "Meeting 1", "Plan Futuro": "Plan Futuro", "Sin Beneficio Definido": "Sin Valor Def", Regresada: STATUS_REGRESADA };

/** Etapa de Monday «Meeting 2»: la Meeting 2 ya se hizo pero nadie eligió la siguiente acción («Por definir»). En la app también se
 *  completa la Meeting 2 desde ahí: el PM elige la siguiente acción y se conserva la fecha Meet 2 que ya tenía. */
export const ETAPA_MEETING2_HECHA = "Meeting 2";

/** ¿La acción está pendiente en esta etapa? (la Meeting 2 también en la etapa heredada «Meeting 2»). */
export function estaPendiente(accion: AccionCompletable, statusActual: string | null): boolean {
  const st = claveNombre(statusActual ?? "");
  return st === claveNombre(ETAPA_PENDIENTE[accion]) || (accion === "Meeting 2" && st === claveNombre(ETAPA_MEETING2_HECHA));
}

/** El texto de la etiqueta de Status a la que pasa la iniciativa. «Aprobada» (desde 2026-12-09) ya NO pide la Clase: queda en el Status
 *  «Aprobada» y un Admin le asigna la Clase en Calidad y Cumplimiento → Aprobadas (ahí el Status pasa a PM "A"/"B"/"C", ver planClasificar).
 *  «Meeting 2» → «Meeting 1»: el status lleva el nombre de la última reunión hecha (ya hubo M1, falta M2). */
export function statusDeSiguiente(siguiente: SiguienteAccion): string {
  switch (siguiente) {
    case "Meeting 2": return "Meeting 1";
    case "Plan Futuro": return "Plan Futuro";
    case "Sin Beneficio Definido": return "Sin Valor Def";
    case "Aprobada": return STATUS_APROBADA;
  }
}

/** Asignar la Clase a una iniciativa ya aprobada (pestaña «Aprobadas»): solo estando aprobada (sin Clase, o con ella para corregirla).
 *  Devuelve el texto del Status al que pasa: PM "A", PM "B" o PM "C". */
export function planClasificar(d: { statusActual: string | null; clase: unknown }): { ok: true; statusTexto: string; clase: ClaseAprobada } | { ok: false; error: string } {
  const estado = d.statusActual ?? "";
  if (claveNombre(estado) !== claveNombre(STATUS_APROBADA) && !claseDeAprobacion(estado)) return { ok: false, error: "Solo se asigna Clase a una iniciativa aprobada" };
  if (!esClaseAprobada(d.clase)) return { ok: false, error: "Elige la Clase (A, B o C)" };
  return { ok: true, statusTexto: `PM "${d.clase}"`, clase: d.clase };
}

// ── Revisión de un Admin: Rechazar o Regresar una iniciativa «Aprobada» que todavía no tiene Clase (pedido 2026-12-14) ──
// «Regresar» → Status «Regresada»: el PM la ve en su lista y puede volver a aprobarla (vuelve a «Aprobada» y al Admin). «Rechazar» →
// Status «No aprobada»: queda cerrada y fuera de toda métrica. El motivo es opcional y queda en el historial.

export const DECISIONES_REVISION = ["rechazar", "regresar"] as const;
export type DecisionRevision = (typeof DECISIONES_REVISION)[number];
export const esDecisionRevision = (v: unknown): v is DecisionRevision => (DECISIONES_REVISION as readonly unknown[]).includes(v);
export const MAX_MOTIVO_REVISION = 500;
/** Lo que se anota en el historial («accion») para cada decisión. */
export const ACCION_REVISION: Record<DecisionRevision, "Rechazar" | "Regresar"> = { rechazar: "Rechazar", regresar: "Regresar" };

/** Valida «Rechazar / Regresar»: solo una iniciativa en «Aprobada» (todavía sin Clase y sin proyecto); una ya clasificada ya tiene su proyecto. */
export function planRevisar(d: { statusActual: string | null; decision: unknown; motivo?: unknown }):
  | { ok: true; decision: DecisionRevision; statusTexto: string; motivo: string | null }
  | { ok: false; error: string } {
  if (!esDecisionRevision(d.decision)) return { ok: false, error: "Elige Rechazar o Regresar" };
  if (!esAprobadaSinClase(d.statusActual ?? "")) return { ok: false, error: "Solo se rechaza o se regresa una iniciativa aprobada que todavía no tiene Clase" };
  const motivo = typeof d.motivo === "string" ? d.motivo.trim() : "";
  if (motivo.length > MAX_MOTIVO_REVISION) return { ok: false, error: `El motivo es muy largo (máximo ${MAX_MOTIVO_REVISION} caracteres)` };
  return { ok: true, decision: d.decision, statusTexto: d.decision === "rechazar" ? STATUS_NO_APROBADA : STATUS_REGRESADA, motivo: motivo || null };
}

/** La última revisión de un Admin (Rechazar / Regresar) que quedó en el historial: qué se decidió, cuándo y por qué. null si no hay. */
export function ultimaRevision(historial: CambioHistorial[]): { decision: DecisionRevision; motivo: string | null; fecha: string } | null {
  const hechas = historial
    .filter((c) => c.campo === "accion" && c.despues !== null && typeof c.despues === "object"
      && ((c.despues as { accion?: unknown }).accion === ACCION_REVISION.rechazar || (c.despues as { accion?: unknown }).accion === ACCION_REVISION.regresar))
    .sort((a, b) => a.fecha.localeCompare(b.fecha));
  const u = hechas[hechas.length - 1];
  if (!u) return null;
  const d = u.despues as { accion: string; motivo?: unknown };
  return { decision: d.accion === ACCION_REVISION.rechazar ? "rechazar" : "regresar", motivo: typeof d.motivo === "string" && d.motivo.trim() ? d.motivo.trim() : null, fecha: u.fecha };
}

/** Busca la etiqueta de un Status por su texto (sin importar mayúsculas, acentos ni el tipo de comillas de PM "A"). */
export function buscarEtiqueta<T extends { texto: string }>(etiquetas: T[], texto: string): T | undefined {
  const clase = claseDeAprobacion(texto);
  if (clase) return etiquetas.find((e) => claseDeAprobacion(e.texto) === clase);
  return etiquetas.find((e) => claveNombre(e.texto) === claveNombre(texto));
}

export type PlanCompletar =
  /** `statusTexto` y `siguiente` son null cuando solo se cierra Sin Beneficio Definido («Completar»): el Status no cambia. */
  | { ok: true; accion: AccionCompletable; statusTexto: string | null; siguiente: SiguienteAccion | null; fecha: string | null }
  | { ok: false; error: string };

/** Valida «completar la acción» y dice a qué etapa pasa. Solo se completa estando pendiente (Meeting 1: en New; Meeting 2: en «Meeting 1»; Plan Futuro: en «Plan Futuro»). */
export function planCompletar(d: {
  accion: unknown; statusActual: string | null; siguiente: unknown;
  /** Plan Futuro: la fecha en que se retoma (YYYY-MM-DD). */
  fecha?: unknown;
  /** Hoy en Guatemala (YYYY-MM-DD): la fecha para retomar tiene que ser posterior. */
  hoy?: string;
}): PlanCompletar {
  if (!esAccionCompletable(d.accion)) return { ok: false, error: "Esa acción no se completa con el botón" };
  if (!estaPendiente(d.accion, d.statusActual)) return { ok: false, error: `${d.accion} ya no está pendiente en esta iniciativa` };
  if (!(siguientesDe(d.accion) as readonly unknown[]).includes(d.siguiente)) return { ok: false, error: "Elige la siguiente acción" };
  // Sin Beneficio Definido + «Completar»: se cierra sin aprobar; el Status se queda como está y no hay más acciones
  if (d.siguiente === OPCION_COMPLETAR) return { ok: true, accion: d.accion, statusTexto: null, siguiente: null, fecha: null };
  if (!esSiguienteAccion(d.siguiente)) return { ok: false, error: "Elige la siguiente acción" };
  // Plan Futuro: pide la fecha en que se retoma (y de ella salen los recordatorios)
  let fecha: string | null = null;
  if (d.siguiente === "Plan Futuro") {
    fecha = fechaValida(d.fecha);
    if (!fecha) return { ok: false, error: "Elige la fecha en que se va a retomar" };
    if (d.hoy && fecha <= d.hoy) return { ok: false, error: "La fecha para retomar tiene que ser posterior a hoy" };
  }
  return { ok: true, accion: d.accion, statusTexto: statusDeSiguiente(d.siguiente), siguiente: d.siguiente, fecha };
}

/** Cambiar la fecha en que se retoma una iniciativa en Plan Futuro (botón «Cambiar fecha» del timeline). Por ahora SOLO estando en la
 *  etapa «Plan Futuro»; la nueva fecha sigue la misma regla que al elegirla (posterior a hoy) y tiene que ser distinta de la que tiene.
 *  De ella salen solos el recordatorio (5 días hábiles antes) y la «Próxima acción». */
export function planCambiarFechaPlanFuturo(d: {
  statusActual: string | null;
  fecha: unknown;
  /** La fecha que tiene hoy la columna Plan Futuro (YYYY-MM-DD), si tiene. */
  actual?: unknown;
  /** Hoy en Guatemala (YYYY-MM-DD). */
  hoy: string;
}): { ok: true; fecha: string } | { ok: false; error: string } {
  if (!estaPendiente("Plan Futuro", d.statusActual)) return { ok: false, error: "Solo se cambia la fecha de las iniciativas en Plan Futuro" };
  const fecha = fechaValida(d.fecha);
  if (!fecha) return { ok: false, error: "Elige la fecha en que se va a retomar" };
  if (fecha <= d.hoy) return { ok: false, error: "La fecha para retomar tiene que ser posterior a hoy" };
  if (fecha === d.actual) return { ok: false, error: "Es la misma fecha que ya tiene" };
  return { ok: true, fecha };
}

/** Días hábiles antes de la fecha de Plan Futuro en que aparece el recordatorio (el mismo de la tabla «Plan Futuro» de /iniciativas). */
export const RECORDATORIO_PLAN_FUTURO_DIAS = 5;

/** Una fecha YYYY-MM-DD que existe en el calendario (no «2026-02-31»); null si no. */
export function fechaValida(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const d = parseYMD(v);
  return d && ymd(d) === v.trim() ? v.trim() : null;
}

/** Cuándo salta el recordatorio de un Plan Futuro: 5 días hábiles (sin fines de semana ni asuetos) antes de la fecha en que se retoma. */
export function recordatorioPlanFuturo(fecha: string): string | null {
  const d = fechaValida(fecha) && parseYMD(fecha);
  return d ? ymd(addBusinessDays(d, -RECORDATORIO_PLAN_FUTURO_DIAS, true)) : null;
}

/** Días hábiles después del último recordatorio (el 4.º) en que Sin Beneficio Definido se cierra sola si no se aprueba. */
export const DIAS_CIERRE_ESPERA = 5;

/** El día (YYYY-MM-DD) en que Sin Beneficio Definido se cierra sola: 5 días hábiles después del último de los 4 recordatorios.
 *  null mientras falten recordatorios por enviar (o no se sepa cuándo se mandó el último). */
export function cierreAutomaticoEspera(enviados: number, ultimoEnvio: Date | null): string | null {
  if (enviados < ESPERA_MAX_CORREOS || !ultimoEnvio) return null;
  return ymd(addBusinessDays(ultimoEnvio, DIAS_CIERRE_ESPERA, true));
}

/** Un cambio del historial (lo que devuelve /historial), solo lo que se usa aquí. */
export interface CambioHistorial { campo: string; despues: unknown; fecha: string }

/** Cuándo se completó una acción: la fecha y hora (ISO) de la última vez que se registró; null si nunca. */
export function momentoDeAccion(historial: CambioHistorial[], accion: string): string | null {
  const veces = historial
    .filter((c) => c.campo === "accion" && c.despues !== null && typeof c.despues === "object" && (c.despues as { accion?: unknown }).accion === accion)
    .map((c) => c.fecha)
    .sort();
  return veces.length ? veces[veces.length - 1] : null;
}
