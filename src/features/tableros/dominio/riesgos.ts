// Riesgos del proyecto (2026-12-29) · la parte PURA: campos, validación, criticidad, permisos y orden. La usan el servidor
// (datos/riesgos.ts), la pestaña «Riesgos» del tablero y sus pruebas. Tabla en supabase/migrations/20261229120000_riesgos.sql.
//
// Campos del PMIS que trajo el usuario: correlativo (R-001), nombre, descripción («Debido a [causa], podría ocurrir [evento],
// lo que afectaría [impacto]»), probabilidad e impacto (1 a 3), criticidad = probabilidad × impacto, estrategia, plan de
// mitigación, responsable (una persona), fecha planificada y fecha real de mitigación, y estado. El «Proyecto» no hace falta:
// el riesgo vive en el tablero del proyecto.
//
// Propuestas mías (decirlas si preguntan): solo en tableros de proyecto; niveles de criticidad 1–2 Baja · 3–4 Media · 6–9 Alta;
// edita quien edita el tablero completo (Admin, el PM y su backup), los demás solo ven; orden: abiertos primero, del más crítico
// al menos crítico.
//
// Reglas del PMIS (2026-12-29, imagen del usuario): Alta (6–9) = plan obligatorio y escalar al sponsor · Media (3–4) = plan y
// revisión semanal del PM · Baja (1–2) = monitorear. Vencido = pasó la fecha planificada y no hay fecha real. Materializado deja
// de ser riesgo (se gestiona como incidente): no cuenta entre los abiertos. Yo hice obligatorio el plan al GUARDAR un Alta abierto.

import { esUuid, textoCorto, textoLargo } from "./minutas";
import { puede, reglaQueAplica, type ReglaPermiso, type TableroRef, type UsuarioTableros } from "./permisos";
import { fechaValida } from "./tipos-columna/tipo";

export const ESTRATEGIAS_RIESGO = ["Evitar", "Mitigar", "Transferir", "Aceptar", "Escalar"] as const;
export type EstrategiaRiesgo = (typeof ESTRATEGIAS_RIESGO)[number];

export const ESTADOS_RIESGO = ["Identificado", "En mitigación", "Mitigado", "Materializado", "Cerrado"] as const;
export type EstadoRiesgo = (typeof ESTADOS_RIESGO)[number];

/** Probabilidad e impacto van de 1 a 3, con estos nombres. */
export const NIVELES_PROBABILIDAD = { 1: "Baja", 2: "Media", 3: "Alta" } as const;
export const NIVELES_IMPACTO = { 1: "Bajo", 2: "Medio", 3: "Alto" } as const;
export type Nivel = 1 | 2 | 3;

/** El formato de la descripción (la nota del PMIS), con un ejemplo. */
export const FORMATO_DESCRIPCION = "Debido a [causa], podría ocurrir [evento], lo que afectaría [impacto].";
export const EJEMPLO_DESCRIPCION =
  "Debido a que el proveedor no ha confirmado la fecha de entrega del equipo, podría ocurrir un retraso en la instalación, "
  + "lo que afectaría la salida en vivo de la primera ola.";

export const LIMITES_RIESGO = { nombre: 120, descripcion: 2000, plan: 4000 } as const;

export interface Riesgo {
  id: string;
  tableroId: string;
  /** El correlativo del proyecto (1 → R-001). */
  numero: number;
  nombre: string;
  descripcion: string;
  probabilidad: Nivel;
  impacto: Nivel;
  estrategia: EstrategiaRiesgo | null;
  plan: string;
  responsablePersonaId: string | null;
  fechaPlan: string | null;
  fechaReal: string | null;
  estado: EstadoRiesgo;
  creadoNombre: string;
  creadoAt: string;
  editadoNombre: string | null;
  editadoAt: string | null;
}

/** Lo que se escribe desde la ventana (crear o editar). */
export type DatosRiesgo = Pick<Riesgo,
  "nombre" | "descripcion" | "probabilidad" | "impacto" | "estrategia" | "plan" | "responsablePersonaId" | "fechaPlan" | "fechaReal" | "estado">;

/** «R-001». */
export const codigoRiesgo = (numero: number) => `R-${String(numero).padStart(3, "0")}`;

/** Criticidad = probabilidad × impacto (1 a 9). */
export const criticidad = (r: Pick<Riesgo, "probabilidad" | "impacto">) => r.probabilidad * r.impacto;

export type NivelCriticidad = "Baja" | "Media" | "Alta";
/** 1–2 Baja · 3–4 Media · 6–9 Alta. */
export function nivelCriticidad(valor: number): NivelCriticidad {
  return valor >= 6 ? "Alta" : valor >= 3 ? "Media" : "Baja";
}

/** La tabla de criticidad del PMIS: puntaje y lo que pide cada nivel (de la más alta a la más baja). */
export const NIVELES_CRITICIDAD: readonly { nivel: NivelCriticidad; puntaje: string; accion: string }[] = [
  { nivel: "Alta", puntaje: "6–9", accion: "Plan obligatorio y escalar al sponsor" },
  { nivel: "Media", puntaje: "3–4", accion: "Plan y revisión semanal del PM" },
  { nivel: "Baja", puntaje: "1–2", accion: "Monitorear" },
];
export const accionCriticidad = (n: NivelCriticidad) => NIVELES_CRITICIDAD.find((x) => x.nivel === n)!.accion;

/** Abierto = todavía puede pasar y se está atendiendo (Identificado o En mitigación). Mitigado y Cerrado ya no piden nada, y
 *  Materializado deja de ser riesgo: se gestiona como incidente (issue). */
export const riesgoAbierto = (estado: EstadoRiesgo) => estado === "Identificado" || estado === "En mitigación";

/** Vencido: pasó la fecha planificada, no hay fecha real y el riesgo sigue abierto. `hoy` en AAAA-MM-DD. */
export const mitigacionVencida = (r: Pick<Riesgo, "estado" | "fechaPlan" | "fechaReal">, hoy: string) =>
  riesgoAbierto(r.estado) && !!r.fechaPlan && !r.fechaReal && r.fechaPlan < hoy;

/** Criticidad Alta pide plan: abierto, Alta y sin plan escrito. */
export const faltaPlan = (r: Pick<Riesgo, "estado" | "probabilidad" | "impacto" | "plan">) =>
  riesgoAbierto(r.estado) && nivelCriticidad(criticidad(r)) === "Alta" && !r.plan.trim();

const rango = (estado: EstadoRiesgo) => (riesgoAbierto(estado) ? 0 : estado === "Materializado" ? 1 : 2);

/** Abiertos primero (del más crítico al menos), luego los materializados y al final los mitigados y cerrados; empate por
 *  correlativo. */
export function ordenarRiesgos<R extends Pick<Riesgo, "estado" | "probabilidad" | "impacto" | "numero">>(rs: R[]): R[] {
  return [...rs].sort((a, b) => rango(a.estado) - rango(b.estado) || criticidad(b) - criticidad(a) || a.numero - b.numero);
}

export interface ResumenRiesgos<R> {
  /** Los abiertos (los que salen en la matriz y en los niveles). */
  abiertos: R[];
  porNivel: Record<NivelCriticidad, number>;
  /** matriz[probabilidad][impacto] → los abiertos de esa casilla. */
  matriz: Record<Nivel, Record<Nivel, R[]>>;
  vencidos: number;
  sinPlan: number;
  materializados: number;
}

/** Lo que muestra el panel de arriba de la tabla. */
export function resumenRiesgos<R extends Pick<Riesgo, "estado" | "probabilidad" | "impacto" | "plan" | "fechaPlan" | "fechaReal">>(
  rs: R[], hoy: string,
): ResumenRiesgos<R> {
  const fila = (): Record<Nivel, R[]> => ({ 1: [], 2: [], 3: [] });
  const matriz: Record<Nivel, Record<Nivel, R[]>> = { 1: fila(), 2: fila(), 3: fila() };
  const porNivel: Record<NivelCriticidad, number> = { Alta: 0, Media: 0, Baja: 0 };
  const abiertos = rs.filter((r) => riesgoAbierto(r.estado));
  for (const r of abiertos) {
    matriz[r.probabilidad][r.impacto].push(r);
    porNivel[nivelCriticidad(criticidad(r))]++;
  }
  return {
    abiertos, porNivel, matriz,
    vencidos: rs.filter((r) => mitigacionVencida(r, hoy)).length,
    sinPlan: rs.filter(faltaPlan).length,
    materializados: rs.filter((r) => r.estado === "Materializado").length,
  };
}

const nivel = (v: unknown): Nivel | null => (v === 1 || v === 2 || v === 3 ? v : typeof v === "string" && /^[123]$/.test(v) ? (Number(v) as Nivel) : null);
const deLista = <T extends string>(lista: readonly T[], v: unknown): T | null => (lista as readonly unknown[]).includes(v) ? (v as T) : null;

/** Valida y limpia lo que llega de la ventana. Devuelve los datos o el primer error, en palabras para la persona. */
export function validarRiesgo(d: Record<string, unknown>): { ok: true; datos: DatosRiesgo } | { ok: false; error: string } {
  const nombre = textoCorto(d.nombre, LIMITES_RIESGO.nombre);
  if (!nombre) return { ok: false, error: "Ponle un nombre corto al riesgo." };
  const probabilidad = nivel(d.probabilidad);
  if (!probabilidad) return { ok: false, error: "Elige la probabilidad (Baja, Media o Alta)." };
  const impacto = nivel(d.impacto);
  if (!impacto) return { ok: false, error: "Elige el impacto (Bajo, Medio o Alto)." };
  const estrategia = d.estrategia === null || d.estrategia === undefined || d.estrategia === "" ? null : deLista(ESTRATEGIAS_RIESGO, d.estrategia);
  if (estrategia === null && d.estrategia) return { ok: false, error: "Estrategia no válida." };
  const estado = d.estado === undefined || d.estado === "" ? "Identificado" : deLista(ESTADOS_RIESGO, d.estado);
  if (!estado) return { ok: false, error: "Estado no válido." };
  const responsablePersonaId = d.responsablePersonaId ? (esUuid(d.responsablePersonaId) ? d.responsablePersonaId : undefined) : null;
  if (responsablePersonaId === undefined) return { ok: false, error: "Responsable no válido." };
  const fechaPlan = d.fechaPlan ? fechaValida(d.fechaPlan) : null;
  if (d.fechaPlan && !fechaPlan) return { ok: false, error: "La fecha planificada no es válida." };
  const fechaReal = d.fechaReal ? fechaValida(d.fechaReal) : null;
  if (d.fechaReal && !fechaReal) return { ok: false, error: "La fecha real no es válida." };
  const plan = textoLargo(d.plan, LIMITES_RIESGO.plan);
  if (faltaPlan({ estado, probabilidad, impacto, plan })) {
    return { ok: false, error: "Un riesgo de criticidad Alta necesita su plan de mitigación (y escalarlo al sponsor)." };
  }
  return {
    ok: true,
    datos: {
      nombre, probabilidad, impacto, estrategia, estado, responsablePersonaId, fechaPlan, fechaReal, plan,
      descripcion: textoLargo(d.descripcion, LIMITES_RIESGO.descripcion),
    },
  };
}

/** Lo que el usuario puede hacer con los riesgos de un tablero, con el MISMO motor de permisos del tablero: los ve quien ve el
 *  tablero; los crea, edita y borra quien edita el tablero completo (Admin, el PM y su backup). */
export function permisoRiesgos(u: UsuarioTableros, t: TableroRef, reglas: ReglaPermiso[]): { ver: boolean; editar: boolean } {
  if (u.esAdmin) return { ver: true, editar: true };
  if (!puede(u, "ver", t, reglas)) return { ver: false, editar: false };
  return { ver: true, editar: puede(u, "editar_valor", t, reglas) && !reglaQueAplica(u, t, reglas)?.soloLoMio };
}

/** La pestaña «Riesgos» solo existe en los tableros de proyecto. */
export const tieneRiesgos = (t: { categoria: string }) => t.categoria === "proyecto";

/** Un riesgo vencido para la campanita: el responsable y el PM del proyecto reciben la alerta (regla del PMIS). */
export interface AlertaRiesgo {
  id: string;
  tableroId: string;
  /** «R-003 · Retraso del proveedor». */
  titulo: string;
  /** «PM-024 · Nombre del proyecto». */
  proyecto: string;
  fechaPlan: string;
  nivel: NivelCriticidad;
  /** Por qué le llega: es el responsable, el PM del proyecto, o las dos. */
  como: ("responsable" | "pm")[];
}

/** Evento del navegador que lanza la pestaña Riesgos al guardar: la campanita vuelve a pedir sus alertas (el aviso en vivo no
 *  recarga en la misma pestaña que hizo el cambio). */
export const EVENTO_RIESGOS_CAMBIARON = "pmo:riesgos-cambiaron";

/** Un riesgo de un proyecto ligado a una prioridad (Prioridades GG · «Riesgos principales y mitigación»), en cualquier estado. */
export interface RiesgoPrioridad extends Pick<Riesgo,
  "id" | "numero" | "nombre" | "probabilidad" | "impacto" | "estrategia" | "plan" | "fechaPlan" | "fechaReal" | "estado"> {
  /** Código del proyecto (PM-2710). */
  proyecto: string;
  responsable: string | null;
}

/** Máximo de riesgos que muestra una prioridad (los más críticos); el resto se cuenta. */
export const TOPE_RIESGOS_PRIORIDAD = 6;
