// Prioridades de Gerencia General (/prioridades, la reunión de los lunes): cada prioridad es un objetivo del tablero
// Estrategia con su «Año». Lo que tiene ligado sale de dos lados:
//  · automático: las iniciativas y los PML cuya «Estrategia 🔝» es esa prioridad (lo nuevo del año nace así);
//  · a mano: las columnas «Iniciativas ligadas» y «PML ligados» del propio tablero Estrategia. Sirven para los proyectos
//    que siguen de un año anterior: se ligan a la prioridad SIN cambiarles su estrategia original (cambiarla movería su
//    Unidad de Negocio, su País y lo que ve su Sponsor en el resto de la app);
//  · a mano desde el TABLERO del proyecto (pedido 2026-12-29): «Prioridad GG» (tableros.estrategia_id) para el proyecto que no nació de una
//    iniciativa (o cuya iniciativa no lleva a ninguna prioridad). Solo liga el proyecto a la prioridad aquí; no toca nada más del proyecto.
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
  /** Las personas del directorio en su «Sponsor»: quién la ve sin la acción prioridades_ver_todas. */
  sponsorIds: string[];
  pm: string[];
  /** Códigos de proyecto ligados (PM-011…), sin repetir y en orden. */
  proyectos: string[];
  /** De esos, los que solo llegan por la «Prioridad GG» puesta a mano en su tablero (no por una iniciativa). */
  proyectosAMano: string[];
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
  /** true = el usuario ve solo las prioridades donde es el Sponsor (no tiene prioridades_ver_todas). */
  soloSponsor: boolean;
}

/** La acción que deja ver TODAS las prioridades (src/lib/registry.ts). */
export const ACCION_VER_TODAS_PRIORIDADES = "prioridades_ver_todas";

/** Qué prioridades ve el usuario (2026-12-29, regla del usuario): cada Sponsor, solo las suyas; todas, solo quien tiene la acción
 *  prioridades_ver_todas (Admin la tiene siempre). `personaId` = su persona del directorio (null = no está ligado a ninguna). */
export type AlcancePrioridades = { todas: true } | { todas: false; personaId: string | null };
export const VER_TODAS: AlcancePrioridades = { todas: true };

export const veLaPrioridad = (a: AlcancePrioridades, p: Pick<Prioridad, "sponsorIds">): boolean =>
  a.todas || (!!a.personaId && p.sponsorIds.includes(a.personaId));

export interface EntradaPrioridades {
  estrategia: TableroCompleto;
  iniciativas: TableroCompleto | null;
  pml: TableroCompleto | null;
  /** Tableros de proyecto vigentes: su código, la iniciativa de la que nacieron (Ini ID) y la prioridad que se les puso a mano en su tablero. */
  proyectos: { codigo: string | null; desdeIniciativa: string | null; estrategiaId?: string | null }[];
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

/** Las prioridades (de todos los años) que ve el usuario, en el orden del tablero. */
export function prioridadesVisibles(e: EntradaPrioridades, alcance: AlcancePrioridades): Prioridad[] {
  return todasLasPrioridades(e).filter((p) => veLaPrioridad(alcance, p));
}

/** Las prioridades de `anio` (o del año por defecto) que ve el usuario, con lo que cada una tiene ligado. Sin `anio` pero con
 *  `prioridadId` (un enlace a una prioridad, p. ej. desde la campanita), el año de esa prioridad. Los años: solo los que tienen
 *  alguna que el usuario ve. */
export function armarPrioridades(e: EntradaPrioridades, anio: number | null, anioActual: number, opciones: {
  prioridadId?: string | null; alcance?: AlcancePrioridades;
} = {}): PrioridadesAnio {
  const { prioridadId = null, alcance = VER_TODAS } = opciones;
  const soloSponsor = !alcance.todas;
  const todas = prioridadesVisibles(e, alcance);
  const anios = [...new Set(todas.map((p) => p.anio))].sort((a, b) => b - a);
  const pedida = anio === null && prioridadId ? todas.find((p) => p.id === prioridadId)?.anio ?? null : null;
  const elegido = anio !== null && anios.includes(anio) ? anio : pedida ?? anioPorDefecto(anios, anioActual);
  if (elegido === null) return { anio: null, anios, prioridades: [], soloSponsor };
  return { anio: elegido, anios, prioridades: todas.filter((p) => p.anio === elegido), soloSponsor };
}

/** ¿La persona es Sponsor de alguna prioridad (cualquier item del tablero Estrategia, de cualquier año)? Para darle el rol Sponsor
 *  sola al entrar por primera vez (lib/users.ts). */
export function esSponsorDeAlguna(estrategia: TableroCompleto, personaId: string): boolean {
  return estrategia.elementos.some((x) => !x.parentId && sponsorsDe(estrategia, x.id).includes(personaId));
}

/** Los Sponsors (personas) de un elemento del tablero Estrategia: para saber si alguien puede ver esa prioridad sin armarlas todas. */
export function sponsorsDe(estrategia: TableroCompleto, elementoId: string): string[] {
  const x = estrategia.elementos.find((el) => el.id === elementoId && !el.parentId);
  const c = columna(estrategia, COLUMNAS_PRIORIDAD.sponsor, "persona");
  return x && c ? ids(c, x.valores[c.id]) : [];
}

export interface PrioridadCorta { id: string; nombre: string; corto: string; anio: number }

export interface PrioridadDelProyecto {
  /** Prioridades a las que llega el proyecto por una iniciativa (automáticas o «Iniciativas ligadas»). Si hay, no se pone a mano. */
  porIniciativa: PrioridadCorta[];
  /** La que se le puso a mano en su tablero (null = ninguna, o ya no existe / ya no tiene Año). */
  aMano: PrioridadCorta | null;
  /** Todas las prioridades (con Año) para elegir, del año más nuevo al más viejo. */
  opciones: PrioridadCorta[];
}

/** La «Prioridad GG» de un proyecto (su código) para mostrarla en su tablero. `estrategiaId` = la puesta a mano. */
export function prioridadDelProyecto(e: EntradaPrioridades, codigo: string | null, estrategiaId: string | null): PrioridadDelProyecto {
  const todas = todasLasPrioridades(e);
  const corta = (p: Prioridad): PrioridadCorta => ({ id: p.id, nombre: p.nombre, corto: p.corto, anio: p.anio });
  const cod = codigo?.trim().toUpperCase() ?? "";
  const porIniciativa = cod ? todas.filter((p) => p.proyectos.includes(cod) && !p.proyectosAMano.includes(cod)).map(corta) : [];
  const aMano = todas.find((p) => p.id === estrategiaId);
  const opciones = [...todas].sort((a, b) => b.anio - a.anio).map(corta); // sort estable: dentro del año, el orden del tablero
  return { porIniciativa, aMano: aMano ? corta(aMano) : null, opciones };
}

/** Todas las estrategias con Año, con lo que cada una tiene ligado (en el orden del tablero). */
function todasLasPrioridades(e: EntradaPrioridades): Prioridad[] {
  const est = e.estrategia;
  const cAnio = columna(est, COLUMNAS_PRIORIDAD.anio, "numero") ?? columna(est, COLUMNAS_PRIORIDAD.anio);
  const cCorto = columna(est, COLUMNAS_PRIORIDAD.corto);
  const cSponsor = columna(est, COLUMNAS_PRIORIDAD.sponsor, "persona");
  const cPm = columna(est, COLUMNAS_PRIORIDAD.pm, "persona");
  const cIniLigadas = columna(est, COLUMNAS_PRIORIDAD.iniciativas, "relacion");
  const cPmlLigados = columna(est, COLUMNAS_PRIORIDAD.pml, "relacion");

  const items = itemsEnOrden(est);
  const anioDe = (x: Elemento) => (cAnio ? numero(x.valores[cAnio.id]) : null);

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

  // Proyectos con la prioridad puesta a mano en su tablero: estrategia → códigos.
  const aManoPorEst = new Map<string, string[]>();
  for (const p of e.proyectos) {
    const cod = p.codigo?.trim().toUpperCase();
    if (!cod || !p.estrategiaId) continue;
    aManoPorEst.set(p.estrategiaId, [...(aManoPorEst.get(p.estrategiaId) ?? []), cod]);
  }

  return items.flatMap((p): Prioridad[] => {
    const anioP = anioDe(p);
    if (anioP === null) return [];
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

    const proyectosAMano: string[] = [];
    for (const cod of aManoPorEst.get(p.id) ?? []) {
      if (proyectos.includes(cod)) continue;
      proyectos.push(cod);
      proyectosAMano.push(cod);
    }

    const autoPml = [...pmlPorId.values()].filter((x) => apuntaA(x, pmlHaciaEst, p.id));
    const manualPml = ids(cPmlLigados, p.valores[cPmlLigados?.id ?? ""]).map((id) => pmlPorId.get(id)).filter((x): x is Elemento => !!x);
    const pmlIds = [...new Set([...autoPml, ...manualPml].map((x) => x.mondayItemId ?? x.id))];

    return [{
      id: p.id,
      nombre: p.nombre,
      corto: texto(cCorto, p.valores[cCorto?.id ?? ""]) || p.nombre,
      anio: anioP,
      sponsor: nombres(cSponsor, p),
      sponsorIds: ids(cSponsor, p.valores[cSponsor?.id ?? ""]),
      pm: nombres(cPm, p),
      proyectos: proyectos.sort((a, b) => a.localeCompare(b, "es", { numeric: true })),
      proyectosAMano,
      pml: pmlIds,
      iniciativasSinProyecto: sinProyecto,
    }];
  });
}
