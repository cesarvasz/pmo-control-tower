// La DEFINICIÓN de un tablero: su estructura (y opcionalmente sus elementos) con claves locales en
// vez de ids de base de datos. Es la forma común de tres cosas:
//   · una plantilla guardada (plantillas.definicion)
//   · un tablero a punto de crearse desde una plantilla
//   · un board de Monday a punto de importarse
// El servidor la "materializa" (datos/materializar.ts) asignando ids nuevos. Lógica PURA.

import { tipoColumna } from "./tipos-columna";
import { limpiarPasos, type PasoEntregable } from "./pasos-entregable";
import { esRolProyecto, type RolProyecto } from "./roles-proyecto";
import { ROL_ID_ELEMENTO } from "./id-elemento";
import { etiquetaStatus, type ConfigStatus } from "./tipos-columna/status";
import { FASES_VALOR, porOrden, type Columna, type Elemento, type FaseValor, type Nivel, type TableroCompleto } from "./tablero";

export interface GrupoDef {
  clave: string; titulo: string; color: string | null; fase: FaseValor | null;
  /** Grupo de Monday (su título allá), solo al importar. */
  mondayGrupo?: string | null;
}

export interface ColumnaDef {
  clave: string;
  nivel: Nivel;
  titulo: string;
  tipo: string;
  rol: string | null;
  config: unknown;
  oculta: boolean;
  ancho: number | null;
  mondayColumnId?: string | null;
}

export interface ElementoDef {
  clave: string;
  /** Clave del grupo (items) — null en subelementos. */
  grupo: string | null;
  /** Clave del item padre (subelementos) — null en items. */
  padre: string | null;
  nombre: string;
  /** { claveColumna: valor } */
  valores: Record<string, unknown>;
  mondayItemId?: string | null;
  /** Responsable por rol («pm» | «cku»): al crear el proyecto, el Responsable es la persona con ese rol (dominio/roles-proyecto.ts). */
  responsableRol?: RolProyecto | null;
}

export interface DefinicionTablero {
  version: 1;
  grupos: GrupoDef[];
  columnas: ColumnaDef[];
  elementos: ElementoDef[];
  /** Los pasos (subelementos) que lleva un «Entregable» de desarrollo al crearlo. Sin esta clave rige la lista base (dominio/pasos-entregable.ts);
   *  una lista vacía = sin pasos. */
  pasosEntregable?: PasoEntregable[];
  /** Lo mismo para un entregable que NO es de desarrollo («Otro»). Sin esta clave rige `PASOS_OTRO_BASE` (Lecciones aprendidas). */
  pasosEntregableOtro?: PasoEntregable[];
  /** Lo mismo para un entregable de INNOVACIÓN (2026-12-28). Sin esta clave rige `PASOS_INNOVACION_BASE`; es independiente de la de desarrollo. */
  pasosEntregableInnovacion?: PasoEntregable[];
  /** Fechas CPM BLOQUEADAS (2026-12-14): en los tableros nacidos de esta plantilla, solo un Admin escribe a mano las fechas CPM (columna con rol «plan»).
   *  Sin esta clave (o en false) las edita quien pueda editar el tablero (dominio/cpm.ts). */
  cpmBloqueado?: boolean;
  /** Niveles cuya columna «ID» va OCULTA en los tableros nacidos de esta plantilla (2026-12-14). La columna ID no viaja en la plantilla (la crea la app sola
   *  con el código de cada proyecto), así que solo se guarda si el tablero origen la tenía oculta. */
  idsOcultos?: Nivel[];
}

/** Tipos cuyos valores tiene sentido copiar a una plantilla (no personas, fechas ni avances). */
const TIPOS_QUE_VAN_EN_PLANTILLA = new Set(["texto", "dropdown", "numero"]);

/** ¿Este valor de Status es un estado de «sin iniciar» (p. ej. «Future Steps»)? Ese es el punto de partida de cada proyecto, no un avance. */
function statusSinIniciar(c: Columna, v: unknown): boolean {
  if (c.tipo !== "status" || typeof v !== "string") return false;
  const cfg = tipoColumna("status")!.config.validar(c.config) as ConfigStatus;
  return etiquetaStatus(cfg, v)?.categoria === "sin_iniciar";
}

/**
 * Tablero → definición, para guardarlo como plantilla. Con `conElementos`, se llevan los nombres
 * de sus elementos y subelementos y solo los valores "de estructura" (texto, lista, número) y el
 * Status cuando es de «sin iniciar» (el estado de arranque): no personas, fechas, casillas ni avances
 * (En curso, Hecho…), que son de cada proyecto.
 */
export function tableroADefinicion(t: TableroCompleto, conElementos: boolean): DefinicionTablero {
  const grupos = [...t.grupos].sort(porOrden);
  // El «ID» de un proyecto (PM-024-001) no va: lleva el código de ESE proyecto; cada tablero nuevo recibe el suyo (datos/ids-elemento.ts).
  const columnas = t.columnas.filter((c) => c.rol !== ROL_ID_ELEMENTO)
    .sort((a, b) => (a.nivel === b.nivel ? porOrden(a, b) : a.nivel === "item" ? -1 : 1));
  const copiables = new Set(columnas.filter((c) => TIPOS_QUE_VAN_EN_PLANTILLA.has(c.tipo)).map((c) => c.id));
  const status = new Map(columnas.filter((c) => c.tipo === "status").map((c) => [c.id, c]));
  const responsables = new Set(columnas.filter((c) => c.tipo === "persona" && c.rol === "responsable").map((c) => c.id));
  const items = t.elementos.filter((e) => !e.parentId).sort(porOrden);
  const subs = t.elementos.filter((e) => e.parentId).sort(porOrden);
  // El Responsable viaja con su persona, salvo en los elementos marcados con un rol (PM / CKU): ahí lo resuelve cada proyecto con su PM y su CKU.
  const valores = (e: Elemento) =>
    Object.fromEntries(Object.entries(e.valores).filter(([k, x]) => x !== null && x !== undefined
      && (copiables.has(k) || (status.has(k) && statusSinIniciar(status.get(k)!, x)) || (responsables.has(k) && !esRolProyecto(e.responsableRol)))));

  // El responsable por rol sí va en la plantilla (la persona no: es de cada proyecto).
  const conRol = (e: { responsableRol?: string | null }) => (esRolProyecto(e.responsableRol) ? { responsableRol: e.responsableRol } : {});
  const idsOcultos = (["item", "sub"] as const).filter((n) => t.columnas.some((c) => c.rol === ROL_ID_ELEMENTO && c.nivel === n && c.oculta));

  return {
    version: 1,
    grupos: grupos.map((g) => ({ clave: g.id, titulo: g.titulo, color: g.color, fase: g.fase })),
    columnas: columnas.map((c) => ({ clave: c.id, nivel: c.nivel, titulo: c.titulo, tipo: c.tipo, rol: c.rol, config: c.config, oculta: c.oculta, ancho: c.ancho })),
    elementos: !conElementos ? [] : [
      ...items.map((e) => ({ clave: e.id, grupo: e.grupoId, padre: null, nombre: e.nombre, valores: valores(e), ...conRol(e) })),
      ...subs.filter((s) => items.some((i) => i.id === s.parentId))
        .map((s) => ({ clave: s.id, grupo: null, padre: s.parentId, nombre: s.nombre, valores: valores(s), ...conRol(s) })),
    ],
    ...(idsOcultos.length ? { idsOcultos } : {}),
  };
}

/**
 * Normaliza una definición que viene de la base (jsonb) o de afuera: descarta lo inválido
 * (tipos desconocidos, grupos o padres que no existen) en vez de fallar.
 */
export function validarDefinicion(v: unknown): DefinicionTablero {
  const o = (typeof v === "object" && v !== null ? v : {}) as Record<string, unknown>;
  const lista = (x: unknown) => (Array.isArray(x) ? x.filter((y) => typeof y === "object" && y !== null) as Record<string, unknown>[] : []);
  const texto = (x: unknown, max: number) => (typeof x === "string" ? x.trim().slice(0, max) : "");

  const grupos: GrupoDef[] = [];
  for (const g of lista(o.grupos)) {
    const clave = texto(g.clave, 64);
    if (!clave || grupos.some((x) => x.clave === clave)) continue;
    grupos.push({
      clave, titulo: texto(g.titulo, 80) || "Grupo", color: typeof g.color === "string" ? g.color : null,
      fase: (FASES_VALOR as readonly unknown[]).includes(g.fase) ? (g.fase as FaseValor) : null,
    });
  }
  if (!grupos.length) grupos.push({ clave: "g1", titulo: "Grupo 1", color: null, fase: null });

  const columnas: ColumnaDef[] = [];
  for (const c of lista(o.columnas)) {
    const clave = texto(c.clave, 64);
    const tipo = typeof c.tipo === "string" ? tipoColumna(c.tipo) : undefined;
    if (!clave || !tipo || columnas.some((x) => x.clave === clave)) continue;
    const nivel: Nivel = c.nivel === "sub" ? "sub" : "item";
    const rol = typeof c.rol === "string" && c.rol && !columnas.some((x) => x.nivel === nivel && x.rol === c.rol) ? c.rol : null;
    columnas.push({
      clave, nivel, titulo: texto(c.titulo, 80) || tipo.etiqueta, tipo: tipo.clave, rol,
      config: tipo.config.validar(c.config), oculta: c.oculta === true, ancho: typeof c.ancho === "number" ? c.ancho : null,
      mondayColumnId: typeof c.mondayColumnId === "string" ? c.mondayColumnId : null,
    });
  }

  const elementos: ElementoDef[] = [];
  const items = new Set<string>();
  for (const e of lista(o.elementos)) {
    const clave = texto(e.clave, 64);
    if (!clave || items.has(clave) || elementos.some((x) => x.clave === clave)) continue;
    const padre = typeof e.padre === "string" ? e.padre : null;
    const grupo = typeof e.grupo === "string" ? e.grupo : null;
    if (padre ? !items.has(padre) : !grupos.some((g) => g.clave === grupo)) continue; // padre antes que hijo
    const valores = typeof e.valores === "object" && e.valores !== null ? e.valores as Record<string, unknown> : {};
    if (!padre) items.add(clave);
    elementos.push({
      clave, grupo: padre ? null : grupo, padre, nombre: texto(e.nombre, 255), valores,
      mondayItemId: typeof e.mondayItemId === "string" ? e.mondayItemId : null,
      ...(esRolProyecto(e.responsableRol) ? { responsableRol: e.responsableRol } : {}),
    });
  }
  const idsOcultos = (["item", "sub"] as const).filter((n) => Array.isArray(o.idsOcultos) && o.idsOcultos.includes(n));
  const pasos = limpiarPasos(o.pasosEntregable);
  const pasosOtro = limpiarPasos(o.pasosEntregableOtro);
  const pasosInnovacion = limpiarPasos(o.pasosEntregableInnovacion);
  return {
    version: 1, grupos, columnas, elementos,
    ...(pasos ? { pasosEntregable: pasos } : {}), ...(pasosOtro ? { pasosEntregableOtro: pasosOtro } : {}),
    ...(pasosInnovacion ? { pasosEntregableInnovacion: pasosInnovacion } : {}),
    ...(o.cpmBloqueado === true ? { cpmBloqueado: true } : {}),
    ...(Array.isArray(o.idsOcultos) && idsOcultos.length ? { idsOcultos } : {}),
  };
}

/** Resumen corto de una definición (para listar plantillas). */
export function resumenDefinicion(d: DefinicionTablero) {
  return {
    grupos: d.grupos.length,
    columnas: d.columnas.filter((c) => c.nivel === "item").length,
    columnasSub: d.columnas.filter((c) => c.nivel === "sub").length,
    elementos: d.elementos.filter((e) => !e.padre).length,
    subelementos: d.elementos.filter((e) => e.padre).length,
  };
}
