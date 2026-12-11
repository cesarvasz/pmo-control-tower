// Prioridades de Gerencia General (/prioridades, la reunión de los lunes): cada prioridad es un objetivo del tablero
// Estrategia con su «Año». Lo que tiene ligado sale de dos lados:
//  · automático: las iniciativas y los PML cuya «Estrategia 🔝» es esa prioridad (lo nuevo del año nace así);
//  · a mano: las columnas «Iniciativas ligadas» y «PML ligados» del propio tablero Estrategia. Sirven para los proyectos
//    que siguen de un año anterior: se ligan a la prioridad SIN cambiarles su estrategia original (cambiarla movería su
//    Unidad de Negocio, su País y lo que ve su Sponsor en el resto de la app).
// Una iniciativa ligada aporta su proyecto (su «Project ID», o el proyecto que se creó desde ella) o, si aún no tiene,
// queda como «iniciativa sin proyecto» (va en Valuación o Aprobación). Módulo PURO.

import { tipoColumna } from "./tipos-columna";
import { claveNombre } from "./personas";
import { columnasNuevaIni } from "./nueva-iniciativa";
import { porOrden, textoCelda, type Columna, type Elemento, type TableroCompleto } from "./tablero";

/** Títulos de las columnas del tablero Estrategia que lee la página (se buscan sin importar mayúsculas ni tildes). */
export const COLUMNAS_PRIORIDAD = {
  anio: "Año",
  corto: "Nombre corto",
  sponsor: "Sponsor",
  pm: "PM",
  iniciativas: "Iniciativas ligadas",
  pml: "PML ligados",
} as const;

export interface IniciativaSinProyecto {
  id: string;
  /** Ini ID (IN-123); "" si no tiene. */
  iniId: string;
  nombre: string;
  /** Grupo del tablero de Iniciativas (Nuevas Iniciativas, Aprobadas, En espera…). */
  grupo: string;
  status: string;
}

export interface Prioridad {
  /** Id del elemento en el tablero Estrategia. */
  id: string;
  nombre: string;
  /** «Nombre corto» (la pestaña); si está vacío, el nombre. */
  corto: string;
  anio: number;
  sponsor: string[];
  pm: string[];
  /** Códigos de proyecto ligados (PM-011…), sin repetir y en orden. */
  proyectos: string[];
  /** PML ligados, con el id que usa el dashboard (el de Monday si vino de allá; si no, el del elemento). */
  pml: string[];
  iniciativasSinProyecto: IniciativaSinProyecto[];
}

export interface PrioridadesAnio {
  /** Año que se muestra (null = el tablero no tiene ninguna estrategia con Año). */
  anio: number | null;
  /** Años con al menos una estrategia, del más nuevo al más viejo. */
  anios: number[];
  prioridades: Prioridad[];
}

export interface EntradaPrioridades {
  estrategia: TableroCompleto;
  iniciativas: TableroCompleto | null;
  pml: TableroCompleto | null;
  /** Tableros de proyecto vigentes: su código y la iniciativa de la que nacieron (Ini ID). */
  proyectos: { codigo: string | null; desdeIniciativa: string | null }[];
  /** persona.id → nombre */
  personas: Map<string, string>;
}

// ── Lectura de celdas ───────────────────────────────────────────────────

const itemsDe = (t: TableroCompleto) => t.columnas.filter((c) => c.nivel === "item");

function columna(t: TableroCompleto, titulo: string, tipo?: string): Columna | undefined {
  const k = claveNombre(titulo);
  return itemsDe(t).find((c) => claveNombre(c.titulo) === k && (!tipo || c.tipo === tipo));
}

/** Las columnas Relación (nivel item) que apuntan al tablero `destino`. */
function relacionesHacia(t: TableroCompleto, destino: string): Columna[] {
  return itemsDe(t).filter((c) => {
    if (c.tipo !== "relacion") return false;
    const cfg = c.config as { tableroId?: unknown } | null;
    return cfg?.tableroId === destino;
  });
}

/** Ids guardados en una celda Persona o Relación (validados como lo hace su tipo). */
function ids(c: Columna | undefined, valor: unknown): string[] {
  if (!c) return [];
  const tipo = tipoColumna(c.tipo);
  if (!tipo) return [];
  const v = tipo.valor.validar(valor, tipo.config.validar(c.config));
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
}

function numero(valor: unknown): number | null {
  const n = typeof valor === "number" ? valor : typeof valor === "string" && valor.trim() !== "" ? Number(valor) : NaN;
  return Number.isFinite(n) ? Math.trunc(n) : null;
}

const texto = (c: Columna | undefined, valor: unknown) => (c ? textoCelda(c, valor).trim() : "");

/** Elementos de nivel item en el orden en que se ven: por grupo y, dentro del grupo, por su orden. */
function itemsEnOrden(t: TableroCompleto): Elemento[] {
  const ordenGrupo = new Map(t.grupos.map((g) => [g.id, g.orden]));
  return t.elementos
    .filter((e) => !e.parentId)
    .sort((a, b) => (ordenGrupo.get(a.grupoId ?? "") ?? 0) - (ordenGrupo.get(b.grupoId ?? "") ?? 0) || porOrden(a, b));
}

// ── Año por defecto ─────────────────────────────────────────────────────

/** El año más nuevo que tenga prioridades sin pasar del año que viene (en diciembre ya se ve el plan del siguiente).
 *  Si todos son más nuevos, el más viejo de ellos. null si no hay ninguno. */
export function anioPorDefecto(anios: number[], anioActual: number): number | null {
  const ok = anios.filter((a) => a <= anioActual + 1);
  if (ok.length) return Math.max(...ok);
  return anios.length ? Math.min(...anios) : null;
}

// ── Armado ──────────────────────────────────────────────────────────────

/** Las prioridades de `anio` (o del año por defecto) con lo que cada una tiene ligado. */
export function armarPrioridades(e: EntradaPrioridades, anio: number | null, anioActual: number): PrioridadesAnio {
  const est = e.estrategia;
  const cAnio = columna(est, COLUMNAS_PRIORIDAD.anio, "numero") ?? columna(est, COLUMNAS_PRIORIDAD.anio);
  const cCorto = columna(est, COLUMNAS_PRIORIDAD.corto);
  const cSponsor = columna(est, COLUMNAS_PRIORIDAD.sponsor, "persona");
  const cPm = columna(est, COLUMNAS_PRIORIDAD.pm, "persona");
  const cIniLigadas = columna(est, COLUMNAS_PRIORIDAD.iniciativas, "relacion");
  const cPmlLigados = columna(est, COLUMNAS_PRIORIDAD.pml, "relacion");

  const items = itemsEnOrden(est);
  const anioDe = (x: Elemento) => (cAnio ? numero(x.valores[cAnio.id]) : null);
  const anios = [...new Set(items.map(anioDe).filter((a): a is number => a !== null))].sort((a, b) => b - a);
  const elegido = anio !== null && anios.includes(anio) ? anio : anioPorDefecto(anios, anioActual);
  if (elegido === null) return { anio: null, anios, prioridades: [] };

  const nombres = (c: Columna | undefined, x: Elemento) =>
    ids(c, x.valores[c?.id ?? ""]).map((id) => e.personas.get(id)).filter((n): n is string => !!n);

  // Iniciativas: su proyecto (Project ID o el proyecto creado desde ella) y a qué estrategia(s) apuntan.
  const ini = e.iniciativas;
  const iniCols = ini ? columnasNuevaIni(ini.columnas) : null;
  const cProjectId = ini ? columna(ini, "Project ID") : undefined;
  const iniHaciaEst = ini ? relacionesHacia(ini, est.tablero.id) : [];
  const codigos = new Set(e.proyectos.map((p) => p.codigo?.trim().toUpperCase()).filter((c): c is string => !!c));
  const codigoPorIniId = new Map(
    e.proyectos
      .filter((p) => p.codigo && p.desdeIniciativa)
      .map((p) => [p.desdeIniciativa!.trim().toUpperCase(), p.codigo!.trim().toUpperCase()]),
  );
  const grupoIni = new Map((ini?.grupos ?? []).map((g) => [g.id, g.titulo]));
  const iniPorId = new Map((ini ? itemsEnOrden(ini) : []).map((x) => [x.id, x]));
  const iniIdDe = (x: Elemento) => (iniCols?.iniId ? texto(iniCols.iniId, x.valores[iniCols.iniId.id]).toUpperCase() : "");
  const proyectoDe = (x: Elemento): string | null => {
    const pid = texto(cProjectId, x.valores[cProjectId?.id ?? ""]).toUpperCase();
    if (pid && codigos.has(pid)) return pid;
    const iniId = iniIdDe(x);
    return (iniId && codigoPorIniId.get(iniId)) || null;
  };

  // PML: el id con que los conoce el dashboard y a qué estrategia(s) apuntan.
  const pml = e.pml;
  const pmlHaciaEst = pml ? relacionesHacia(pml, est.tablero.id) : [];
  const pmlPorId = new Map((pml ? itemsEnOrden(pml) : []).map((x) => [x.id, x]));

  const apuntaA = (x: Elemento, cols: Columna[], destino: string) => cols.some((c) => ids(c, x.valores[c.id]).includes(destino));

  const prioridades = items.filter((x) => anioDe(x) === elegido).map((p): Prioridad => {
    // Iniciativas: primero las automáticas (en el orden del tablero de Iniciativas), luego las ligadas a mano.
    const autoIni = [...iniPorId.values()].filter((x) => apuntaA(x, iniHaciaEst, p.id));
    const manualIni = ids(cIniLigadas, p.valores[cIniLigadas?.id ?? ""]).map((id) => iniPorId.get(id)).filter((x): x is Elemento => !!x);
    const proyectos: string[] = [];
    const sinProyecto: IniciativaSinProyecto[] = [];
    const vistas = new Set<string>();
    for (const x of [...autoIni, ...manualIni]) {
      if (vistas.has(x.id)) continue;
      vistas.add(x.id);
      const codigo = proyectoDe(x);
      if (codigo) {
        if (!proyectos.includes(codigo)) proyectos.push(codigo);
      } else {
        sinProyecto.push({
          id: x.id, iniId: iniIdDe(x), nombre: x.nombre, grupo: grupoIni.get(x.grupoId ?? "") ?? "",
          status: iniCols?.status ? texto(iniCols.status, x.valores[iniCols.status.id]) : "",
        });
      }
    }

    const autoPml = [...pmlPorId.values()].filter((x) => apuntaA(x, pmlHaciaEst, p.id));
    const manualPml = ids(cPmlLigados, p.valores[cPmlLigados?.id ?? ""]).map((id) => pmlPorId.get(id)).filter((x): x is Elemento => !!x);
    const pmlIds = [...new Set([...autoPml, ...manualPml].map((x) => x.mondayItemId ?? x.id))];

    return {
      id: p.id,
      nombre: p.nombre,
      corto: texto(cCorto, p.valores[cCorto?.id ?? ""]) || p.nombre,
      anio: elegido,
      sponsor: nombres(cSponsor, p),
      pm: nombres(cPm, p),
      proyectos: proyectos.sort((a, b) => a.localeCompare(b, "es", { numeric: true })),
      pml: pmlIds,
      iniciativasSinProyecto: sinProyecto,
    };
  });

  return { anio: elegido, anios, prioridades };
}
