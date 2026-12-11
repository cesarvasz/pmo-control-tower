// src/lib/ckuDetalle.ts
// Detalle de QUÉ se mide en Cumplimiento de Entrega y en Calidad de Entregas de un CKU
// (Players): las unidades que entran, el resultado de cada una y cómo pesa cada fuente
// (Iniciativas y las Clases A, B y C de Proyectos y PML, con los pesos del EVM). Sale de los mismos
// constructores de filas que la página de auditoría, y su `pct` coincide con el del
// scoreboard (calcEntregaStatsPonderado / calcReprocesoStatsPonderado). Módulo PURO.

import { actividadExcusadaCku, buildEntregaRows, buildReprocesoRows, calidadActividadCkuResp, cerroDentroDeNuevaFecha, entregaActividadCku, entregablesDelCku, notaCalidadCku, projPhaseKey, redondearPct, type MotivoCalidadActividad } from "@/lib/dashboard";
import { esActividadATiempo } from "@/lib/ckuAjustes";
import { claseDeItemProyecto, claseDePml, fuenteDeClase, type Clase } from "@/lib/claseProyecto";
import { cuentaPara, unidadesMedidas, type UnidadMedida as UnidadPorItem } from "@/lib/medicionItem";
import { lateExcused, type DelayMap } from "@/lib/delay";
import { EVM_WEIGHTS, FUENTES_EVM, FUENTE_EVM_LABEL, weightedEvm, type FuenteEvm } from "@/lib/health";
import { splitBoardName } from "@/lib/proj";
import type { ClaseEntry, IniItem, ProjBoard, ProjItem, ReqItem } from "@/types";

/** Qué es la unidad (para listarla): una Iniciativa, un PML o la actividad de un Proyecto. NO es la fuente del peso
 *  (ver `fuenteEvm` de la unidad: Iniciativas o la Clase en la que cuenta). */
export type FuenteMedida = "ini" | "req" | "proj";
export const FUENTE_LABEL: Record<FuenteMedida, string> = { ini: "Iniciativas", req: "PML", proj: "Proyectos" };
const fuenteDe = (source: "REQ" | "Proyecto" | "Iniciativa"): FuenteMedida =>
  source === "REQ" ? "req" : source === "Proyecto" ? "proj" : "ini";
/** La fuente del peso de un PML o Iniciativa: Iniciativas, o la Clase del PML (C si nadie le asignó otra). */
const fuenteEvmDe = (source: "REQ" | "Proyecto" | "Iniciativa", id: string, clases: Record<string, ClaseEntry>): FuenteEvm | null =>
  source === "Iniciativa" ? "ini" : fuenteDeClase(claseDePml(id, clases));
/** Cómo se llama la fuente del peso de una unidad; null = sin clase. */
export const fuenteEvmLabel = (f: FuenteEvm | null): string => (f ? FUENTE_EVM_LABEL[f] : "Sin clasificar");

/** Los ids de los PML que ya están CERRADOS en Monday. */
const pmlCerrados = (req: { id: string; estado: string }[]): Set<string> => new Set(req.filter((r) => r.estado === "CERRADO").map((r) => r.id));

export interface UnidadMedida {
  id: string;
  fuente: FuenteMedida;
  /** De qué fuente de la nota EVM cuenta: Iniciativas o la Clase (A/B/C) de su PML o proyecto; null si no
   *  tiene clase (no pesa en la nota hasta que se le asigne una). */
  fuenteEvm: FuenteEvm | null;
  nombre: string;
  /** Fase / grupo (vacío si ya va dentro del nombre). */
  fase: string;
  /** Cumplimiento: ok = a tiempo · excusado = atraso con responsable que no penaliza · atraso = penaliza.
   *  Calidad: ok = nota 100 · atraso = nota 0 (PML e Iniciativas: según su responsable; actividades de
   *  Proyectos: según sus fechas). */
  estado: "ok" | "parcial" | "excusado" | "atraso";
  /** ¿Entra en la nota? Un atraso excusado (PML, Iniciativa o actividad de un Proyecto) se EXCLUYE:
   *  no suma ni resta. */
  cuenta: boolean;
  /** 0–1 que aporta a su fuente (Cumplimiento: 1 a tiempo / 0 atraso · Calidad: nota ÷ 100). */
  valor: number;
  /** Solo Calidad: nota 0 / 100. */
  nota?: number;
  /** Responsable asignado, con la etiqueta original (sin el cambio PM ↔ CKU). */
  responsable: string | null;
  /** Solo Proyectos: el proyecto (board) al que pertenece la actividad, p. ej. "PM-013 · TDP ADU". */
  proyecto?: string;
  /** Solo PML: ya está CERRADO en Monday (de ahí se puede mandar la encuesta NPS). En Cumplimiento también entran los que
   *  solo cerraron una fase, por eso no basta con que sea una unidad. */
  cerrado?: boolean;
}

// ── Cumplimiento de Proyectos: proyecto → item → actividad ───────────────────
// La unidad que se mide es la ACTIVIDAD (subitem) de un item de la Fase 3, ambos a cargo del CKU; el item solo las agrupa.

/** Una actividad (subitem) de un item de Fase 3. ok / atraso = ya cerró con veredicto y cuenta;
 *  excusado = cerró tarde pero su fase tiene un responsable ≠ CKU, así que no cuenta;
 *  pendiente = todavía sin veredicto (sin cerrar, o sin fechas): no cuenta. */
export interface ActividadCumplimiento {
  id: string;
  nombre: string;
  status: string;
  deadline: Date | null;
  /** "Actual End": cuándo cerró en realidad. */
  cierre: Date | null;
  estado: "ok" | "atraso" | "excusado" | "pendiente";
  /** El PMO la dejó «a tiempo» a mano aunque en Monday figure con atraso (ver ckuAjustes). */
  ajustada: boolean;
  /** "New Limit Date": la nueva fecha límite, si se movió. */
  nuevaFecha: Date | null;
  /** Cerró después de su Limit Date pero dentro de la nueva: cumple por ella. */
  porNuevaFecha: boolean;
  /** Persona responsable de la actividad en Monday (columna "Responsible"). */
  responsable: string | null;
}

/** Un item (entregable) de la Fase 3 con sus actividades, por fecha límite. */
export interface ItemCumplimiento {
  id: string;
  nombre: string;
  status: string;
  deadline: Date | null;
  /** Persona responsable del item en Monday (columna "Responsible"; "Resp" si esa viene vacía). */
  responsable: string | null;
  actividades: ActividadCumplimiento[];
}

/** Un proyecto (board con plantilla nueva) y los items de su Fase 3. */
export interface ProyectoCumplimiento {
  proyecto: string;
  /** Id del board en Monday: para abrir el Status Card del proyecto. */
  boardId: string;
  /** Su Clase (A/B/C, o «Sin clasificar»): la fuente del peso de sus actividades. */
  clase: Clase;
  /** Responsable asignado al atraso de la Fase 3 (etiqueta original); null si no hay. */
  responsableFase: string | null;
  items: ItemCumplimiento[];
}

export interface ConteoActividades { ok: number; atraso: number; excusado: number; pendiente: number }

/** Cuántas actividades hay en cada estado. A tiempo = ok · Cuentan = ok + atraso. */
export function contarActividades(items: ItemCumplimiento[]): ConteoActividades {
  const c: ConteoActividades = { ok: 0, atraso: 0, excusado: 0, pendiente: 0 };
  for (const it of items) for (const a of it.actividades) c[a.estado]++;
  return c;
}

/** Cronológico: sin fecha límite al final. */
const porFechaLimite = (a: { deadline: Date | null; nombre: string }, b: { deadline: Date | null; nombre: string }) =>
  (a.deadline?.getTime() ?? Infinity) - (b.deadline?.getTime() ?? Infinity) || a.nombre.localeCompare(b.nombre);

/** Los items con atrasos que penalizan primero, luego los de atraso excusado, luego el resto. */
const rangoItem = (it: ItemCumplimiento) =>
  it.actividades.some((a) => a.estado === "atraso") ? 0 : it.actividades.some((a) => a.estado === "excusado") ? 1 : 2;

/** Arma el árbol proyecto → item → actividad de la Fase 3 (ya recortada a plantilla nueva). Un item sin
 *  actividades (p. ej. ninguna cae en el mes filtrado) no se lista, ni el proyecto que se quede sin items.
 *  `delays` es el mapa con PM ↔ CKU intercambiado (decide la excusa, por fase y por actividad); `delaysOriginal`,
 *  solo para la etiqueta. */
function armarProyectos(fase3: ProjItem[], delays: DelayMap, delaysOriginal: DelayMap, clases: Record<string, ClaseEntry>): ProyectoCumplimiento[] {
  const porBoard = new Map<string, ProyectoCumplimiento>();
  for (const p of fase3) {
    if (p.subitems.length === 0) continue;
    const llave = projPhaseKey(p.boardId, p.grupo);
    let proy = porBoard.get(p.boardId);
    if (!proy) {
      const { code, name } = splitBoardName(p.boardName);
      proy = { proyecto: code ? `${code} · ${name}` : name, boardId: p.boardId, clase: claseDeItemProyecto(p, clases), responsableFase: delaysOriginal[llave]?.responsible ?? null, items: [] };
      porBoard.set(p.boardId, proy);
    }
    proy.items.push({
      id: p.id, nombre: p.name, status: p.status, deadline: p.deadline,
      responsable: p.responsible?.trim() || p.resp?.trim() || null,
      actividades: p.subitems.map((s): ActividadCumplimiento => {
        const entrega = entregaActividadCku(s);
        return {
          id: s.id, nombre: s.name, status: s.status, deadline: s.deadline ?? null, cierre: s.actualEnd ?? null,
          // Un responsable elegido para la actividad manda sobre el de su fase (ver actividadExcusadaCku).
          estado: entrega === "on-time" ? "ok" : entrega === "late" ? (actividadExcusadaCku(s.id, llave, delays) ? "excusado" : "atraso") : "pendiente",
          // Ajuste del PMO: la única razón, además de la nueva fecha, por la que el veredicto difiere del de Monday.
          ajustada: s.entrega === "late" && esActividadATiempo(s.id),
          nuevaFecha: s.newLimitDate ?? null,
          porNuevaFecha: s.entrega === "late" && !esActividadATiempo(s.id) && cerroDentroDeNuevaFecha(s),
          responsable: s.responsible?.trim() || null,
        };
      }).sort(porFechaLimite),
    });
  }
  const proyectos = [...porBoard.values()];
  for (const proy of proyectos) proy.items.sort((a, b) => rangoItem(a) - rangoItem(b) || a.nombre.localeCompare(b.nombre));
  const conAtraso = (proy: ProyectoCumplimiento) => (contarActividades(proy.items).atraso > 0 ? 0 : 1);
  return proyectos.sort((a, b) => conAtraso(a) - conAtraso(b) || a.proyecto.localeCompare(b.proyecto));
}

// ── Calidad de Proyectos: proyecto → item → actividad ────────────────────────
// Igual que en Cumplimiento, la unidad es la ACTIVIDAD a cargo del CKU de un entregable suyo de la Fase 3.

/** Una actividad en Calidad. `nota` 100 = calidad 1 · 0 = calidad 0 · null = todavía no se mide (no cuenta). */
export interface ActividadCalidad {
  id: string;
  nombre: string;
  status: string;
  deadline: Date | null;
  /** "Actual End": cuándo cerró en realidad. */
  cierre: Date | null;
  /** "New Limit Date": la nueva fecha límite, si se movió. */
  nuevaFecha: Date | null;
  /** Persona responsable de la actividad en Monday (columna "Responsible"). */
  responsable: string | null;
  nota: 0 | 100 | null;
  motivo: MotivoCalidadActividad | null;
  /** Calidad 0 a la que un Admin le eligió un responsable ≠ CKU: no cuenta (sale de la nota). */
  excusada: boolean;
}

export interface ItemCalidad {
  id: string;
  nombre: string;
  status: string;
  deadline: Date | null;
  /** Persona responsable del item en Monday (columna "Responsible"; "Resp" si esa viene vacía). */
  responsable: string | null;
  actividades: ActividadCalidad[];
}

export interface ProyectoCalidadCku {
  proyecto: string;
  boardId: string;
  /** Su Clase (A/B/C, o «Sin clasificar»): la fuente del peso de sus actividades. */
  clase: Clase;
  items: ItemCalidad[];
}

export interface ConteoCalidad { buenas: number; malas: number; sinMedir: number; excusadas: number }

/** Cuántas actividades tienen calidad 1, calidad 0 (las que penalizan), cuántas todavía no se miden y cuántas
 *  tienen calidad 0 pero están excusadas por el responsable elegido (no cuentan). */
export function contarCalidad(items: ItemCalidad[]): ConteoCalidad {
  const c: ConteoCalidad = { buenas: 0, malas: 0, sinMedir: 0, excusadas: 0 };
  for (const it of items) for (const a of it.actividades) {
    if (a.nota === 100) c.buenas++;
    else if (a.nota === 0) { if (a.excusada) c.excusadas++; else c.malas++; }
    else c.sinMedir++;
  }
  return c;
}

/** Arma el árbol proyecto → item → actividad con la Calidad de cada actividad (la Fase 3 ya recortada a
 *  lo del CKU). Los items con calidad 0 primero, y el proyecto con peor calidad primero. Un item sin
 *  actividades no se lista, ni el proyecto que se quede sin items. */
function armarProyectosCalidad(fase3: ProjItem[], reproceso: DelayMap, clases: Record<string, ClaseEntry>): ProyectoCalidadCku[] {
  const porBoard = new Map<string, ProyectoCalidadCku>();
  for (const p of fase3) {
    if (p.subitems.length === 0) continue;
    let proy = porBoard.get(p.boardId);
    if (!proy) {
      const { code, name } = splitBoardName(p.boardName);
      proy = { proyecto: code ? `${code} · ${name}` : name, boardId: p.boardId, clase: claseDeItemProyecto(p, clases), items: [] };
      porBoard.set(p.boardId, proy);
    }
    proy.items.push({
      id: p.id, nombre: p.name, status: p.status, deadline: p.deadline,
      responsable: p.responsible?.trim() || p.resp?.trim() || null,
      actividades: p.subitems.map((s): ActividadCalidad => {
        const c = calidadActividadCkuResp(s, reproceso);
        return {
          id: s.id, nombre: s.name, status: s.status, deadline: s.deadline ?? null, cierre: s.actualEnd ?? null,
          nuevaFecha: s.newLimitDate ?? null, responsable: s.responsible?.trim() || null,
          nota: c?.nota ?? null, motivo: c?.motivo ?? null, excusada: c?.excusada ?? false,
        };
      }).sort(porFechaLimite),
    });
  }
  const proyectos = [...porBoard.values()];
  const malas = (it: ItemCalidad) => contarCalidad([it]).malas;
  for (const proy of proyectos) proy.items.sort((a, b) => malas(b) - malas(a) || a.nombre.localeCompare(b.nombre));
  const pct = (proy: ProyectoCalidadCku) => {
    const c = contarCalidad(proy.items);
    return c.buenas + c.malas > 0 ? c.buenas / (c.buenas + c.malas) : 2;   // sin nada medido, al final
  };
  return proyectos.sort((a, b) => pct(a) - pct(b) || a.proyecto.localeCompare(b.proyecto));
}

// ── Proyectos medidos por item (plantilla nueva de la app, ver lib/medicionItem.ts) ──
// Cada item y subitem ya cerrado le cuenta al CKU si salió bien en un item suyo, o si el atraso se le cargó a él (rol CKU). Se listan como un
// proyecto más: proyecto → item → (el item mismo y sus subitems).

/** Las unidades por item que cuentan para este CKU en Cumplimiento (con su veredicto) o en Calidad (con su nota). */
function porItemDelCku(proj: ProjItem[], cku: string, de: "cumplimiento" | "calidad"): UnidadPorItem[] {
  return unidadesMedidas(proj).filter((u) => {
    const v = de === "cumplimiento" ? u.cumplimiento : u.calidad;
    return v !== null && cuentaPara(u, de === "cumplimiento" ? u.cumplimiento === "a-tiempo" : u.calidad === 100, { rol: "cku", nombre: cku });
  });
}

/** Agrupa unidades por proyecto y por item; `actividad` convierte una unidad en su renglón. */
function arbolPorItem<A extends { nombre: string }, T extends { proyecto: string; boardId: string; clase: Clase; items: { id: string; nombre: string; status: string; deadline: Date | null; responsable: string | null; actividades: A[] }[] }>(
  unidades: UnidadPorItem[], clases: Record<string, ClaseEntry>, actividad: (u: UnidadPorItem) => A, proyecto: (base: { proyecto: string; boardId: string; clase: Clase }) => T,
): T[] {
  const porBoard = new Map<string, T>();
  for (const u of unidades) {
    const it = u.item;
    let proy = porBoard.get(it.boardId);
    if (!proy) {
      const { code, name } = splitBoardName(it.boardName);
      proy = proyecto({ proyecto: code ? `${code} · ${name}` : name, boardId: it.boardId, clase: claseDeItemProyecto(it, clases) });
      porBoard.set(it.boardId, proy);
    }
    let item = proy.items.find((x) => x.id === it.id);
    if (!item) { item = { id: it.id, nombre: it.name, status: it.status, deadline: it.deadline, responsable: it.responsible?.trim() || null, actividades: [] }; proy.items.push(item); }
    item.actividades.push(actividad(u));
  }
  return [...porBoard.values()].sort((a, b) => a.proyecto.localeCompare(b.proyecto));
}

const nombreDeUnidad = (u: UnidadPorItem) => (u.sub ? u.sub.name : `${u.item.name} (el item)`);

export interface FuenteResumen {
  /** Fuente de la nota EVM: Iniciativas o una Clase (A/B/C). */
  fuente: FuenteEvm;
  label: string;
  /** Unidades que entran en la nota de esta fuente. */
  total: number;
  /** Cumplimiento: a tiempo · Calidad: unidades con nota 100. */
  buenas: number;
  /** 0–100 de la fuente (Cumplimiento: % a tiempo · Calidad: nota promedio); null sin unidades. */
  pct: number | null;
  /** Peso base del EVM (ver EVM_WEIGHTS en lib/health.ts). */
  peso: number;
  /** Peso real tras repartir el de las fuentes sin unidades; null si esta fuente no tiene unidades. */
  pesoEfectivo: number | null;
}

export interface DetalleMedicion {
  /** La misma cifra del scoreboard. */
  pct: number | null;
  /** Una por fuente de la nota EVM, en el orden de FUENTES_EVM (Iniciativas, Clase A, B, C). */
  fuentes: FuenteResumen[];
  /** Unidades que cuentan pero no tienen Clase («Sin clasificar»): no pesan en la nota hasta que se les asigne una. */
  sinClase: number;
  unidades: UnidadMedida[];
  /** Solo Cumplimiento: los proyectos (Fase 3) con sus items y actividades, incluidas las que no
   *  cuentan (excusadas y pendientes) para poder verlas. */
  proyectos?: ProyectoCumplimiento[];
  /** Solo Calidad: los proyectos (Fase 3) con sus items y actividades, incluidas las que todavía no se miden. */
  proyectosCalidad?: ProyectoCalidadCku[];
}

interface Scope {
  ini: IniItem[]; req: ReqItem[]; proj: ProjItem[]; projBoards: ProjBoard[];
}

/** Arma el resumen por fuente y el % ponderado a partir de las unidades. */
function resumir(unidades: UnidadMedida[], buena: (u: UnidadMedida) => boolean): DetalleMedicion {
  const cuentan = unidades.filter((u) => u.cuenta);
  const frac = Object.fromEntries(FUENTES_EVM.map((f) => {
    const us = cuentan.filter((u) => u.fuenteEvm === f);
    return [f, us.length ? us.reduce((s, u) => s + u.valor, 0) / us.length : null];
  })) as Record<FuenteEvm, number | null>;
  const wSum = FUENTES_EVM.reduce((s, f) => s + (frac[f] !== null ? EVM_WEIGHTS[f] : 0), 0);

  const fuentes = FUENTES_EVM.map((f): FuenteResumen => {
    const us = cuentan.filter((u) => u.fuenteEvm === f);
    return {
      fuente: f, label: FUENTE_EVM_LABEL[f], total: us.length, buenas: us.filter(buena).length,
      pct: frac[f] === null ? null : redondearPct(frac[f] as number),
      peso: EVM_WEIGHTS[f], pesoEfectivo: frac[f] === null || wSum === 0 ? null : EVM_WEIGHTS[f] / wSum,
    };
  });
  const ponderado = weightedEvm(frac);
  return { pct: ponderado === null ? null : redondearPct(ponderado), fuentes, sinClase: cuentan.filter((u) => u.fuenteEvm === null).length, unidades };
}

/** Detalle de Cumplimiento de Entrega. `s.cku` es el CKU medido: en Proyectos solo cuentan (y se
 *  listan) los entregables a su cargo y, dentro de ellos, las actividades a su cargo. `delays` es el
 *  mapa con PM ↔ CKU ya intercambiado (el que decide qué penaliza, igual que el scoreboard);
 *  `delaysOriginal`, el guardado tal cual, solo para mostrar el responsable con su etiqueta real. */
export function detalleCumplimiento(s: Scope & { cku: string }, delays: DelayMap, delaysOriginal: DelayMap = delays, clases: Record<string, ClaseEntry> = {}): DetalleMedicion {
  // PML: una unidad cada uno (las Iniciativas ya no califican). Un atraso excusado sale de la cuenta (ver calcEntregaStats).
  const cerrados = pmlCerrados(s.req);
  const unidades = buildEntregaRows(s.req, [], s.projBoards, s.ini).filter((r) => !r.informativa).map((r): UnidadMedida => {
    const tarde = r.verdict === "late";
    const base = {
      id: r.id, fuente: fuenteDe(r.source), fuenteEvm: fuenteEvmDe(r.source, r.id, clases),
      nombre: r.name, fase: r.fase, responsable: delaysOriginal[r.id]?.responsible ?? null,
      ...(r.source === "REQ" && { cerrado: cerrados.has(r.id) }),
    };
    if (!tarde) return { ...base, estado: "ok", cuenta: true, valor: 1 };
    if (lateExcused(r.id, delays)) return { ...base, estado: "excusado", cuenta: false, valor: 0 };
    return { ...base, estado: "atraso", cuenta: true, valor: 0 };
  });

  // Proyectos: cada ACTIVIDAD ya cerrada, a cargo del CKU, de un entregable suyo de la Fase 3 (plantilla
  // nueva) es una unidad, igual que en calcEntregaStatsCku (el número del scoreboard). Las pendientes no.
  const proyectos = armarProyectos(entregablesDelCku(s.proj, s.cku), delays, delaysOriginal, clases);
  for (const proy of proyectos) {
    for (const it of proy.items) {
      for (const a of it.actividades) {
        if (a.estado === "pendiente") continue;
        unidades.push({
          id: a.id, fuente: "proj", fuenteEvm: fuenteDeClase(proy.clase), nombre: a.nombre, fase: it.nombre, proyecto: proy.proyecto,
          estado: a.estado, cuenta: a.estado !== "excusado", valor: a.estado === "ok" ? 1 : 0,
          responsable: a.estado === "ok" ? null : proy.responsableFase,
        });
      }
    }
  }
  // Proyectos medidos por item: items y subitems ya cerrados que le cuentan al CKU.
  const porItem = porItemDelCku(s.proj, s.cku, "cumplimiento");
  const arbol = arbolPorItem<ActividadCumplimiento, ProyectoCumplimiento>(porItem, clases, (u): ActividadCumplimiento => ({
    id: u.id, nombre: nombreDeUnidad(u), status: (u.sub ?? u.item).status, deadline: u.limite, cierre: u.hecho,
    estado: u.cumplimiento === "a-tiempo" ? "ok" : "atraso", ajustada: false, nuevaFecha: u.nuevaFecha,
    porNuevaFecha: u.cumplimiento === "a-tiempo" && !!u.hecho && !!u.limite && u.hecho.getTime() > u.limite.getTime(),
    responsable: u.sub?.responsible?.trim() || null,
  }), (b) => ({ ...b, responsableFase: null, items: [] }));
  for (const proy of arbol) {
    for (const it of proy.items) {
      for (const a of it.actividades) {
        unidades.push({
          id: a.id, fuente: "proj", fuenteEvm: fuenteDeClase(proy.clase), nombre: a.nombre, fase: it.nombre, proyecto: proy.proyecto,
          estado: a.estado === "ok" ? "ok" : "atraso", cuenta: true, valor: a.estado === "ok" ? 1 : 0, responsable: null,
        });
      }
      it.actividades.sort(porFechaLimite);
    }
  }
  return { ...resumir(unidades, (u) => u.estado !== "atraso"), proyectos: [...proyectos, ...arbol] };
}

/** Detalle de Calidad de Entregas de un CKU (misma convención de mapas que detalleCumplimiento).
 *  PML e Iniciativas valen 100 si su responsable no es el CKU y 0 si lo es (o no hay nadie asignado).
 *  Proyectos: cada actividad a cargo del CKU, de sus entregables de la Fase 3, vale 100 o 0 por sus
 *  fechas (ver calidadActividadCku); las que aún no se miden no son unidades, y las de calidad 0 a las que un
 *  Admin les eligió un responsable ≠ CKU (clave: su id en `reproceso`) quedan excusadas: no cuentan. */
export function detalleCalidad(s: Scope & { cku: string }, reproceso: DelayMap, reprocesoOriginal: DelayMap = reproceso, clases: Record<string, ClaseEntry> = {}): DetalleMedicion {
  const cerrados = pmlCerrados(s.req);
  const unidades = buildReprocesoRows(s.req, [], s.projBoards, reproceso, s.ini).filter((r) => !r.informativa).map((r): UnidadMedida => {
    const nota = notaCalidadCku(r.id, reproceso);
    return {
      id: r.id, fuente: fuenteDe(r.source), fuenteEvm: fuenteEvmDe(r.source, r.id, clases), nombre: r.name, fase: r.fase,
      ...(r.source === "REQ" && { cerrado: cerrados.has(r.id) }),
      estado: nota === 100 ? "ok" : "atraso",
      cuenta: true, valor: nota / 100, nota,
      responsable: reprocesoOriginal[r.id]?.responsible ?? null,
    };
  });

  const proyectosCalidad = armarProyectosCalidad(entregablesDelCku(s.proj, s.cku), reproceso, clases);
  for (const proy of proyectosCalidad) {
    for (const it of proy.items) {
      for (const a of it.actividades) {
        if (a.nota === null) continue;
        unidades.push({
          id: a.id, fuente: "proj", fuenteEvm: fuenteDeClase(proy.clase), nombre: a.nombre, fase: it.nombre, proyecto: proy.proyecto,
          estado: a.nota === 100 ? "ok" : a.excusada ? "excusado" : "atraso", cuenta: !a.excusada, valor: a.nota / 100, nota: a.nota, responsable: null,
        });
      }
    }
  }
  const porItem = porItemDelCku(s.proj, s.cku, "calidad");
  const arbol = arbolPorItem<ActividadCalidad, ProyectoCalidadCku>(porItem, clases, (u): ActividadCalidad => ({
    id: u.id, nombre: nombreDeUnidad(u), status: (u.sub ?? u.item).status, deadline: u.limite, cierre: u.hecho, nuevaFecha: u.nuevaFecha,
    responsable: u.sub?.responsible?.trim() || null, nota: u.calidad, motivo: u.calidad === 100 ? "a-tiempo" : "tarde", excusada: false,
  }), (b) => ({ ...b, items: [] }));
  for (const proy of arbol) {
    for (const it of proy.items) {
      for (const a of it.actividades) {
        if (a.nota === null) continue;
        unidades.push({
          id: a.id, fuente: "proj", fuenteEvm: fuenteDeClase(proy.clase), nombre: a.nombre, fase: it.nombre, proyecto: proy.proyecto,
          estado: a.nota === 100 ? "ok" : "atraso", cuenta: true, valor: a.nota / 100, nota: a.nota, responsable: null,
        });
      }
      it.actividades.sort(porFechaLimite);
    }
  }
  return { ...resumir(unidades, (u) => u.nota === 100), proyectosCalidad: [...proyectosCalidad, ...arbol] };
}
