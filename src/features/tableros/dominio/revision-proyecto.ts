// «Datos faltantes» de un proyecto nacido de una Iniciativa (2026-12-09): lo que le falta para medirse bien en las métricas (EVM,
// Cumplimiento, Calidad, Beneficio, Player del PM y de los CKUs). Se revisa sobre lo MISMO que ven las métricas: el proyecto ya procesado
// (projProcess) y enlazado con su iniciativa (buildIniLookup), no sobre las celdas crudas. Lógica PURA.

import { isFase3 } from "@/lib/dashboard";
import type { ProjBoard, ProjItem } from "@/types";
import { rolesFaltantes, textoRolRequerido } from "./categorias";

export type SeccionRevision = "proyecto" | "estructura" | "elementos";
/** «requerido» = sin eso el proyecto no se mide bien; «recomendado» = se mide, pero incompleto. */
export type Importancia = "requerido" | "recomendado";

export interface PuntoRevision {
  clave: string;
  seccion: SeccionRevision;
  importancia: Importancia;
  /** Qué se revisa. */
  titulo: string;
  ok: boolean;
  /** Qué falta y cómo se arregla (si está ok, qué hay). */
  detalle: string;
  /** Hasta 5 elementos a los que les falta (con su ID del tablero si lo tienen). */
  ejemplos?: string[];
  /** Cuántos elementos están en falta (cuando el punto es por elemento). */
  cantidad?: number;
}

export interface RevisionProyecto {
  puntos: PuntoRevision[];
  /** Puntos sin cumplir (requeridos y recomendados). */
  faltan: number;
  faltanRequeridos: number;
  /** Sin ningún requerido pendiente: ya se mide bien (puede quedar algo recomendado). */
  completo: boolean;
}

export interface EntradaRevision {
  clase: "A" | "B" | "C" | null;
  /** El proyecto enriquecido con lo de su iniciativa (PM, CKU, Estrategia, Sponsor, Benefit Type); null si no se pudo armar. */
  board: Pick<ProjBoard, "pm" | "cku" | "estrategia" | "sponsor" | "benefitType"> | null;
  items: ProjItem[];
  /** Títulos de los grupos del tablero (también los vacíos). */
  grupos: string[];
  columnas: { rol: string | null; nivel?: string }[];
  categoria: string;
}

const MAX_EJEMPLOS = 5;
const nombreDe = (x: { codigo?: string; name: string }) => (x.codigo ? `${x.codigo} · ${x.name}` : x.name);
const lista = (xs: string[]) => (xs.length ? xs : undefined);
const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;

/** Un punto «por elemento»: ok si ninguno está en falta. */
function porElemento(
  base: Pick<PuntoRevision, "clave" | "seccion" | "importancia" | "titulo">, enFalta: string[], total: number, textos: { falta: string; ok: string },
): PuntoRevision {
  const ok = enFalta.length === 0;
  return {
    ...base, ok, cantidad: enFalta.length,
    detalle: ok ? textos.ok : `${plural(enFalta.length, textos.falta.split("|")[0], textos.falta.split("|")[1])} de ${total}.`,
    ejemplos: lista(enFalta.slice(0, MAX_EJEMPLOS)),
  };
}

const dePuntoDelProyecto = (clave: string, titulo: string, importancia: Importancia, valor: string | undefined | null, falta: string, tiene: (v: string) => string): PuntoRevision => ({
  clave, seccion: "proyecto", importancia, titulo, ok: !!valor?.trim(), detalle: valor?.trim() ? tiene(valor.trim()) : falta,
});

export function revisarProyecto(e: EntradaRevision): RevisionProyecto {
  const puntos: PuntoRevision[] = [];
  const { board, items } = e;

  // ── Del proyecto (lo que sale de su iniciativa y de la Clasificación) ──
  puntos.push({
    clave: "clase", seccion: "proyecto", importancia: "requerido", titulo: "Clase", ok: !!e.clase,
    detalle: e.clase ? `Clase ${e.clase}.` : "No tiene Clase: las métricas no lo cuentan. Asígnala (A, B o C) en Calidad y Cumplimiento → Clasificación.",
  });
  puntos.push(dePuntoDelProyecto("pm", "PM", "requerido", board?.pm, "Sin PM: no entra al Player de ningún PM. Pon el PM de la iniciativa y el Responsable de los elementos del proyecto.", (v) => v));
  puntos.push(dePuntoDelProyecto("cku", "CKU", "requerido", board?.cku, "Sin CKU: el CKU no recibe su Cumplimiento ni su Calidad. Ponlo en la iniciativa.", (v) => v));
  puntos.push(dePuntoDelProyecto("estrategia", "Estrategia", "requerido", board?.estrategia, "Sin Estrategia: no se agrupa en el portafolio. Elígela en la iniciativa.", (v) => v));
  puntos.push(dePuntoDelProyecto("sponsor", "Sponsor", "requerido", board?.sponsor, "Sin Sponsor: sale de la Estrategia de la iniciativa. Elige la Estrategia en la iniciativa (y que ella tenga Sponsor).", (v) => v));
  puntos.push(dePuntoDelProyecto("benefit", "Tipo de beneficio", "recomendado", board?.benefitType, "Sin tipo de beneficio: sale de la Clase del proyecto (A = HardSaving, B y C = SoftSaving). Asígnale Clase y el Beneficio se clasifica.", (v) => v));

  // ── De la estructura del tablero ──
  const roles = rolesFaltantes(e.categoria, e.columnas);
  puntos.push({
    clave: "roles", seccion: "estructura", importancia: "requerido", titulo: "Columnas para las métricas", ok: roles.length === 0,
    detalle: roles.length ? `Faltan columnas con rol: ${roles.map(textoRolRequerido).join(" · ")}. Agrégalas en el tablero (Estructura de la plantilla o «+ Columna»).` : "Tiene todas las columnas que piden las métricas.",
  });
  const tieneLaunch = e.grupos.some(isFase3);
  puntos.push({
    clave: "launch", seccion: "estructura", importancia: "requerido", titulo: "Fase Launch", ok: tieneLaunch,
    detalle: tieneLaunch ? "Tiene su grupo Launch." : "Sin un grupo «Launch»: el Cumplimiento y la Calidad solo miden la fase Launch. Nombra así al grupo de la fase 3.",
  });

  // ── De los elementos ──
  puntos.push({
    clave: "hay-elementos", seccion: "elementos", importancia: "requerido", titulo: "Elementos", ok: items.length > 0, cantidad: items.length,
    detalle: items.length ? plural(items.length, "elemento", "elementos") + "." : "El tablero no tiene elementos: no hay nada que medir. Agrégalos en el tablero.",
  });
  if (items.length) {
    const sinResponsable = items.filter((i) => !(i.resp || i.responsible || i.pm).trim()).map(nombreDe);
    puntos.push(porElemento({ clave: "responsable", seccion: "elementos", importancia: "requerido", titulo: "Responsable de cada elemento" }, sinResponsable, items.length,
      { falta: "elemento sin Responsable|elementos sin Responsable", ok: "Todos tienen Responsable." }));

    const sinFecha = items.filter((i) => !i.deadline && !i.cpmStart).map(nombreDe);
    puntos.push(porElemento({ clave: "fecha", seccion: "elementos", importancia: "requerido", titulo: "Fecha límite o Plan de cada elemento" }, sinFecha, items.length,
      { falta: "elemento sin Fecha límite ni Plan|elementos sin Fecha límite ni Plan", ok: "Todos tienen fecha." }));

    const sinCosto = items.filter((i) => !(i.cost > 0)).map(nombreDe);
    puntos.push(porElemento({ clave: "costo", seccion: "elementos", importancia: "recomendado", titulo: "Costo de cada elemento (EVM)" }, sinCosto, items.length,
      { falta: "elemento sin Costo|elementos sin Costo", ok: "Todos tienen Costo." }));

    const launch = items.filter((i) => isFase3(i.grupo));
    const sinActividades = launch.filter((i) => i.subitems.length === 0).map(nombreDe);
    puntos.push({
      ...porElemento({ clave: "actividades", seccion: "elementos", importancia: "requerido", titulo: "Actividades de la fase Launch" }, sinActividades, launch.length,
        { falta: "entregable sin actividades|entregables sin actividades", ok: "Todos los entregables de Launch tienen actividades." }),
      ...(launch.length === 0 && tieneLaunch ? { ok: false, detalle: "La fase Launch no tiene entregables: no hay actividades que midan el Cumplimiento y la Calidad." } : {}),
    });

    const actividades = launch.flatMap((i) => i.subitems.map((s) => ({ ...s, padre: i })));
    const sinFechaAct = actividades.filter((s) => !s.deadline).map((s) => nombreDe({ codigo: s.codigo, name: s.name }));
    puntos.push(porElemento({ clave: "fecha-actividad", seccion: "elementos", importancia: "requerido", titulo: "Fecha límite de cada actividad de Launch" }, sinFechaAct, actividades.length,
      { falta: "actividad sin Fecha límite|actividades sin Fecha límite", ok: "Todas las actividades tienen Fecha límite." }));
    const sinRespAct = actividades.filter((s) => !(s.responsible || s.person || "").trim()).map((s) => nombreDe({ codigo: s.codigo, name: s.name }));
    puntos.push(porElemento({ clave: "responsable-actividad", seccion: "elementos", importancia: "requerido", titulo: "Responsable (CKU) de cada actividad de Launch" }, sinRespAct, actividades.length,
      { falta: "actividad sin Responsable|actividades sin Responsable", ok: "Todas las actividades tienen Responsable." }));
  }

  const pendientes = puntos.filter((p) => !p.ok);
  const requeridos = pendientes.filter((p) => p.importancia === "requerido");
  return { puntos, faltan: pendientes.length, faltanRequeridos: requeridos.length, completo: requeridos.length === 0 };
}
