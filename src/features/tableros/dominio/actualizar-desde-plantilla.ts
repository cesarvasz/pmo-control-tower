// Actualizar un tablero a la versión más reciente de la plantilla de la que nació (opcional, 2026-12-09). Lógica PURA.
//
// Un tablero creado desde una plantilla es una COPIA: lo que se cambie después en la plantilla no le llega solo. Esta función compara el
// tablero con la plantilla y dice qué le falta, SIN tocar nada de lo que ya tiene:
//   · grupos, columnas y elementos de la plantilla que el tablero no tiene (se agregan);
//   · el rol para las métricas de una columna que ya existe pero no lo tenía (se asigna si ese rol está libre).
// También traslada dos cambios de las columnas que ya existen: las ETIQUETAS de un Status o una Lista (quedan como las de la plantilla: se agregan
// las nuevas, se renombran o recolorean las que cambiaron y se quitan las que ya no están, pero una etiqueta que algún elemento usa nunca se quita)
// y el ORDEN de las columnas (las que están en la plantilla se acomodan como en ella; las que el equipo agregó por su cuenta conservan su lugar).
// Nunca borra columnas ni elementos ni cambia los valores de nadie (solo llena la Fase de un paso que no tiene ninguna), y lo que el equipo archivó
// a propósito no se vuelve a traer.
// Se emparejan por NOMBRE (sin tildes ni mayúsculas): grupo por título, columna por nivel + título, elemento por grupo + nombre
// (subelemento: por su item + nombre), porque al crear el tablero se asignan ids nuevos y no queda la clave de la plantilla.
// Una columna que la plantilla RENOMBRÓ no tiene pareja por título: si tiene rol, se empareja por nivel + rol + tipo (un rol es de una sola columna
// por nivel) y el tablero la renombra, en lugar de agregar una repetida con el nombre nuevo (2026-12-11).
// Lo mismo con un GRUPO renombrado: si tiene Fase (V, A, L, O, R) y es el único de esa fase en la plantilla, se empareja con el único grupo activo
// del tablero de esa fase que no tuvo pareja por título, y el tablero lo renombra (2026-12-10; antes agregaba un grupo nuevo con elementos repetidos).
// Y los PASOS de los entregables que ya existen (2026-12-30): su orden y su Fase, como en la lista de la plantilla (ver `planPasos`).

import type { ColumnaDef, DefinicionTablero, ElementoDef, GrupoDef } from "./definicion";
import { pasosDelPaquete, type FasePaso, type PaqueteEntregable } from "./pasos-entregable";
import { porOrden, type Nivel } from "./tablero";

export interface GrupoTablero {
  id: string; titulo: string; archivado: boolean;
  /** Su fase VALOR (sin ella no se empareja un grupo renombrado). */
  fase?: string | null;
}
export interface ColumnaTablero {
  id: string; nivel: Nivel; titulo: string; tipo: string; rol: string | null; archivada: boolean;
  /** Su configuración y su lugar hoy (sin ellos no se miran las etiquetas ni el orden). */
  config?: unknown; orden?: number;
}
export interface ElementoTablero { id: string; grupoId: string | null; parentId: string | null; nombre: string; archivado: boolean }

/** Un paso (subelemento vigente) de un entregable. `fase`: el id de su opción en la columna «Fase» (null = sin Fase). */
export interface PasoTablero { id: string; nombre: string; orden: number; fase: string | null }
/** Un entregable vigente del tablero (Tipo «Entregable»), con el paquete con que se marcó y sus pasos vigentes. */
export interface EntregableTablero { id: string; nombre: string; paquete: PaqueteEntregable; pasos: PasoTablero[] }

export interface EstadoTablero {
  grupos: GrupoTablero[]; columnas: ColumnaTablero[]; elementos: ElementoTablero[];
  /** Cuántos elementos (también archivados) usan cada etiqueta de un Status o una Lista: { columnaId: { etiquetaId: cantidad } }. Sin esto, ninguna etiqueta cuenta como usada. */
  uso?: Record<string, Record<string, number>>;
  /** Los entregables que ya existen, para dejar sus pasos como en la plantilla. Sin esto no se miran los pasos. */
  entregables?: EntregableTablero[];
  /** Los ids de las opciones de la columna «Fase» de los subelementos. Sin la columna (null) no se llena la Fase. */
  opcionesFase?: string[] | null;
}

/** Lo que cambia en los pasos de un entregable que ya existe. */
export interface CambioPasos {
  elementoId: string;
  entregable: string;
  /** Cuántos pasos quedan en otro lugar. */
  movidos: number;
  /** El `orden` nuevo de los pasos que lo cambian. */
  orden: { id: string; orden: number }[];
  /** Los pasos sin Fase que reciben la de la plantilla. */
  fase: { id: string; nombre: string; fase: FasePaso }[];
}

/** Cambios a las etiquetas de un Status o una Lista que ya existe. */
export interface CambioEtiquetas {
  columnaId: string; nivel: Nivel; titulo: string;
  /** La config completa que queda (las etiquetas como en la plantilla). */
  config: unknown;
  agregadas: string[];
  renombradas: { de: string; a: string }[];
  /** Cambió su color o su categoría, pero no su nombre. */
  ajustadas: string[];
  /** Duplicada de otra que sí está en la plantilla: sus elementos pasan a la otra y ésta se quita. */
  fusionadas: { de: string; a: string }[];
  quitadas: string[];
  /** id de una etiqueta que se fusiona → id de la que la reemplaza (para pasar los valores de los elementos). */
  remapa: Record<string, string>;
}

/** Dónde va algo nuevo: en algo que el tablero ya tiene (`id`) o en algo que esta misma actualización crea (`clave` de la plantilla). */
export type Destino = { id: string } | { clave: string };

export interface ElementoNuevo { def: ElementoDef; grupo: Destino | null; padre: Destino | null }

export interface PlanActualizacion {
  grupos: GrupoDef[];
  /** Grupos que ya existen y la plantilla renombró (se emparejan por su fase): pasan a llamarse como en la plantilla. */
  gruposRenombrados: { grupoId: string; de: string; a: string }[];
  columnas: ColumnaDef[];
  /** Columnas que ya existen y reciben el rol que la plantilla les da. */
  roles: { columnaId: string; titulo: string; rol: string }[];
  /** Columnas Status/Lista que ya existen y cuyas etiquetas cambian para quedar como las de la plantilla. */
  etiquetas: CambioEtiquetas[];
  /** Columnas que ya existen y la plantilla renombró (se emparejan por su rol): pasan a llamarse como en la plantilla. */
  renombradas: { columnaId: string; nivel: Nivel; de: string; a: string }[];
  /** Columnas que cambian de lugar para quedar como en la plantilla (`orden` nuevo). */
  orden: { columnaId: string; nivel: Nivel; titulo: string; orden: number }[];
  elementos: ElementoNuevo[];
  /** Entregables que ya existen cuyos pasos cambian de orden o reciben su Fase. */
  pasos: CambioPasos[];
  /** Cosas que no se pueden aplicar tal cual (un tipo distinto, un rol ya ocupado): se avisan y no se tocan. */
  avisos: string[];
  /** Para cada clave de columna de la plantilla, la columna del tablero que le corresponde (la que ya existía). */
  columnaExistente: Map<string, string>;
  vacio: boolean;
}

export const normalizar = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, " ").trim().toLowerCase();

const llaveCol = (nivel: Nivel, titulo: string) => `${nivel}|${normalizar(titulo)}`;

/** Los tipos que guardan una lista de etiquetas y dónde: Status → `etiquetas`, Lista → `opciones`. */
const LISTA_DE_TIPO: Record<string, string> = { status: "etiquetas", dropdown: "opciones" };

/** Texto canónico de un valor JSON: las claves ordenadas (la base guarda los objetos con las claves en otro orden). */
const canon = (v: unknown): string => JSON.stringify(v, (_k, x) => (x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => a.localeCompare(b))) : x));

const idLibre = (usados: Set<string>, preferido: string): string => {
  let id = preferido;
  for (let n = usados.size + 1; usados.has(id); n++) id = String(n);
  usados.add(id);
  return id;
};

/**
 * Deja las etiquetas de un Status o una Lista como las de la plantilla. Cada etiqueta de la plantilla se empareja con una del tablero: primero por
 * su id (la copia conserva los ids con que nació; si la plantilla la renombró, se renombra), luego por su texto (sin tildes ni mayúsculas). Las que no
 * tienen pareja se agregan. Las del tablero sin pareja: si repiten el texto de una que sí tiene (un duplicado), se fusionan con ella; si ningún
 * elemento las usa, se quitan; si alguno las usa, se conservan (y se avisa). Null = no cambia nada.
 */
function sincronizarEtiquetas(tipo: string, actual: unknown, deLaPlantilla: unknown, uso: Record<string, number> | undefined):
  (Omit<CambioEtiquetas, "columnaId" | "nivel" | "titulo"> & { avisos: string[] }) | null {
  const clave = LISTA_DE_TIPO[tipo];
  if (!clave) return null;
  const lee = (c: unknown) => {
    const l = typeof c === "object" && c !== null ? (c as Record<string, unknown>)[clave] : null;
    return (Array.isArray(l) ? l.filter((x): x is Record<string, unknown> => typeof x === "object" && x !== null) : []).map((x): Record<string, unknown> & { id: string } => ({ ...x, id: String(x.id) }));
  };
  const tablero = lee(actual);
  const plantilla = lee(deLaPlantilla).filter((x) => String(x.texto ?? "").trim() !== "");
  const texto = (x: Record<string, unknown>) => normalizar(String(x.texto ?? ""));

  const pareja = new Map<number, number>(); // etiqueta de la plantilla → la del tablero
  const tomadas = new Set<number>();
  const emparejar = (igual: (t: Record<string, unknown>, b: Record<string, unknown>) => boolean) => plantilla.forEach((t, i) => {
    if (pareja.has(i)) return;
    const j = tablero.findIndex((b, k) => !tomadas.has(k) && igual(t, b));
    if (j >= 0) { pareja.set(i, j); tomadas.add(j); }
  });
  emparejar((t, b) => t.id === b.id);
  emparejar((t, b) => texto(t) === texto(b));

  const usados = new Set(tablero.map((b) => b.id));
  const agregadas: string[] = [], renombradas: { de: string; a: string }[] = [], ajustadas: string[] = [];
  const quitadas: string[] = [], fusionadas: { de: string; a: string }[] = [], avisos: string[] = [];
  const remapa: Record<string, string> = {};
  const final: Record<string, unknown>[] = plantilla.map((t, i) => {
    const j = pareja.get(i);
    if (j === undefined) { agregadas.push(String(t.texto)); return { ...t, id: idLibre(usados, t.id) }; }
    const b = tablero[j];
    if (String(b.texto) !== String(t.texto)) renombradas.push({ de: String(b.texto), a: String(t.texto) });
    else if (canon({ ...b, id: 0 }) !== canon({ ...t, id: 0 })) ajustadas.push(String(t.texto));
    return { ...t, id: b.id };
  });

  tablero.forEach((b, k) => {
    if (tomadas.has(k)) return;
    const igual = plantilla.findIndex((t, i) => pareja.has(i) && texto(t) === texto(b));
    if (igual >= 0) { remapa[b.id] = tablero[pareja.get(igual)!].id; fusionadas.push({ de: String(b.texto), a: String(plantilla[igual].texto) }); return; }
    const n = uso?.[b.id] ?? 0;
    if (n === 0) { quitadas.push(String(b.texto)); return; }
    final.push(b); // la usan elementos: se conserva
    avisos.push(`La etiqueta «${b.texto}» ya no está en la plantilla, pero la usan ${n} elemento${n === 1 ? "" : "s"}: se conserva.`);
  });

  if (canon(final) === canon(tablero)) return null;
  const base = typeof actual === "object" && actual !== null ? actual as Record<string, unknown> : {};
  return { config: { ...base, [clave]: final }, agregadas, renombradas, ajustadas, fusionadas, quitadas, remapa, avisos };
}

export function planActualizacion(def: DefinicionTablero, t: EstadoTablero): PlanActualizacion {
  const avisos: string[] = [];

  // ── Grupos ──
  // Pareja de cada grupo de la plantilla: por título (uno activo gana sobre uno archivado). Si no hay uno ACTIVO con ese título y el grupo tiene Fase
  // (y es el único de esa fase en la plantilla), el único grupo activo del tablero con esa fase que no se emparejó por título: la plantilla lo renombró.
  // Un grupo del tablero no se empareja dos veces.
  const grupos: GrupoDef[] = [];
  const gruposRenombrados: PlanActualizacion["gruposRenombrados"] = [];
  const destinoGrupo = new Map<string, Destino | null>(); // clave de plantilla → dónde van sus elementos (null = el equipo lo archivó)
  const parejaGrupo = new Map<string, GrupoTablero>();
  const gruposTomados = new Set<string>();
  for (const g of def.grupos) {
    const x = t.grupos.find((y) => !y.archivado && !gruposTomados.has(y.id) && normalizar(y.titulo) === normalizar(g.titulo))
      ?? t.grupos.find((y) => y.archivado && normalizar(y.titulo) === normalizar(g.titulo));
    if (x) { parejaGrupo.set(g.clave, x); gruposTomados.add(x.id); }
  }
  for (const g of def.grupos) {
    const ya = parejaGrupo.get(g.clave);
    if ((ya && !ya.archivado) || !g.fase || def.grupos.filter((h) => h.fase === g.fase).length !== 1) continue;
    const candidatos = t.grupos.filter((y) => !y.archivado && !gruposTomados.has(y.id) && y.fase === g.fase);
    if (candidatos.length === 1) { parejaGrupo.set(g.clave, candidatos[0]); gruposTomados.add(candidatos[0].id); }
    else if (candidatos.length > 1 && !ya) avisos.push(`El grupo «${g.titulo}» no está en el tablero con ese nombre y hay varios grupos de la fase ${g.fase}: se agrega como grupo nuevo.`);
  }
  for (const g of def.grupos) {
    const existe = parejaGrupo.get(g.clave);
    if (!existe) { grupos.push(g); destinoGrupo.set(g.clave, { clave: g.clave }); continue; }
    if (existe.archivado) { destinoGrupo.set(g.clave, null); continue; } // el equipo lo archivó: no se vuelve a traer
    destinoGrupo.set(g.clave, { id: existe.id });
    if (normalizar(existe.titulo) !== normalizar(g.titulo)) gruposRenombrados.push({ grupoId: existe.id, de: existe.titulo, a: g.titulo });
  }

  // ── Columnas ──
  const columnas: ColumnaDef[] = [];
  const roles: PlanActualizacion["roles"] = [];
  const columnaExistente = new Map<string, string>();
  const etiquetas: PlanActualizacion["etiquetas"] = [];
  const renombradas: PlanActualizacion["renombradas"] = [];
  // Pareja de cada columna de la plantilla: por título; si no hay y tiene rol, la columna activa del tablero con ese mismo rol y tipo (renombrada).
  // Una columna del tablero no se empareja dos veces, y una activa gana sobre una archivada con el mismo título.
  const parejaDe = new Map<string, ColumnaTablero>();
  const tomadas = new Set<string>();
  for (const c of def.columnas) {
    const x = t.columnas.find((y) => !y.archivada && !tomadas.has(y.id) && llaveCol(y.nivel, y.titulo) === llaveCol(c.nivel, c.titulo))
      ?? t.columnas.find((y) => y.archivada && llaveCol(y.nivel, y.titulo) === llaveCol(c.nivel, c.titulo));
    if (x) { parejaDe.set(c.clave, x); tomadas.add(x.id); }
  }
  for (const c of def.columnas) {
    // Sin pareja, o con una archivada de ese título (puede ser la repetida que dejó una actualización anterior): se busca la activa con su rol.
    if ((parejaDe.has(c.clave) && !parejaDe.get(c.clave)!.archivada) || !c.rol) continue;
    const x = t.columnas.find((y) => !y.archivada && !tomadas.has(y.id) && y.nivel === c.nivel && y.rol === c.rol && y.tipo === c.tipo);
    if (x) { parejaDe.set(c.clave, x); tomadas.add(x.id); }
  }
  const rolesUsados = new Set(t.columnas.filter((c) => !c.archivada && c.rol).map((c) => `${c.nivel}|${c.rol}`));
  for (const c of def.columnas) {
    const existe = parejaDe.get(c.clave);
    if (existe) {
      if (existe.archivada) continue; // el equipo la quitó: no se vuelve a traer
      if (existe.tipo !== c.tipo) { avisos.push(`La columna «${c.titulo}» es de otro tipo en el tablero (${existe.tipo}) que en la plantilla (${c.tipo}): no se toca.`); continue; }
      columnaExistente.set(c.clave, existe.id);
      if (normalizar(existe.titulo) !== normalizar(c.titulo)) renombradas.push({ columnaId: existe.id, nivel: c.nivel, de: existe.titulo, a: c.titulo });
      const cambio = sincronizarEtiquetas(c.tipo, existe.config, c.config, t.uso?.[existe.id]);
      if (cambio) {
        const { avisos: delCambio, ...resto } = cambio;
        etiquetas.push({ columnaId: existe.id, nivel: c.nivel, titulo: existe.titulo, ...resto });
        avisos.push(...delCambio.map((a) => `${existe.titulo}: ${a}`));
      }
      if (c.rol && !existe.rol) {
        if (rolesUsados.has(`${c.nivel}|${c.rol}`)) avisos.push(`La columna «${c.titulo}» debería tener el rol «${c.rol}», pero otra columna del tablero ya lo usa.`);
        else { roles.push({ columnaId: existe.id, titulo: existe.titulo, rol: c.rol }); rolesUsados.add(`${c.nivel}|${c.rol}`); }
      }
      continue;
    }
    // Nueva: si su rol ya lo usa otra columna del tablero, entra sin rol (una columna por rol y nivel).
    let nueva = c;
    if (c.rol && rolesUsados.has(`${c.nivel}|${c.rol}`)) {
      avisos.push(`La columna nueva «${c.titulo}» entra sin el rol «${c.rol}», porque otra columna del tablero ya lo usa.`);
      nueva = { ...c, rol: null };
    } else if (c.rol) rolesUsados.add(`${c.nivel}|${c.rol}`);
    columnas.push(nueva);
  }

  // ── Orden de las columnas ──
  // Las columnas del tablero que están en la plantilla ocupan los mismos lugares que hoy, pero en el orden de la plantilla; las demás no se mueven.
  const orden: PlanActualizacion["orden"] = [];
  for (const nivel of ["item", "sub"] as const) {
    const deseado = def.columnas.filter((c) => c.nivel === nivel).map((c) => columnaExistente.get(c.clave))
      .filter((id): id is string => !!id).filter((id, i, l) => l.indexOf(id) === i);
    const lugares = deseado.map((id) => t.columnas.find((x) => x.id === id)).filter((x): x is ColumnaTablero => !!x && x.orden !== undefined);
    if (lugares.length !== deseado.length) continue; // sin su lugar actual no se reordena
    const disponibles = lugares.map((x) => x.orden!).sort((a, b) => a - b);
    deseado.forEach((id, i) => {
      const actual = lugares.find((x) => x.id === id)!;
      if (actual.orden !== disponibles[i]) orden.push({ columnaId: id, nivel, titulo: actual.titulo, orden: disponibles[i] });
    });
  }

  // ── Elementos ──
  // Lo que el tablero ya tiene, contado por (grupo + nombre) y (item + nombre): cada elemento de la plantilla "gasta" uno si existe.
  // Cuenta también lo archivado, para no resucitar lo que el equipo quitó a propósito.
  const cuenta = new Map<string, number>();
  const tomar = (llave: string) => { const n = cuenta.get(llave) ?? 0; if (n > 0) { cuenta.set(llave, n - 1); return true; } return false; };
  for (const e of t.elementos) {
    const llave = e.parentId ? `s|${e.parentId}|${normalizar(e.nombre)}` : `i|${e.grupoId}|${normalizar(e.nombre)}`;
    cuenta.set(llave, (cuenta.get(llave) ?? 0) + 1);
  }
  const archivado = new Map(t.elementos.map((e) => [e.id, e.archivado]));
  const idExistente = new Map<string, string>(); // clave del item de la plantilla → su id en el tablero (si ya estaba)
  const emparejados = new Set<string>(); // ids del tablero ya emparejados con un item de la plantilla
  const elementos: ElementoNuevo[] = [];

  for (const e of def.elementos.filter((x) => !x.padre)) {
    const dest = e.grupo ? destinoGrupo.get(e.grupo) : null;
    if (!dest) continue; // grupo archivado por el equipo
    if ("id" in dest) {
      // El id del item que ya está, para colgarle los subelementos que falten.
      const llave = `i|${dest.id}|${normalizar(e.nombre)}`;
      if (tomar(llave)) {
        const ya = t.elementos.find((x) => !x.parentId && x.grupoId === dest.id && normalizar(x.nombre) === normalizar(e.nombre)
          && !emparejados.has(x.id));
        if (ya) { emparejados.add(ya.id); idExistente.set(e.clave, ya.id); }
        continue;
      }
    }
    elementos.push({ def: e, grupo: dest, padre: null });
  }
  for (const s of def.elementos.filter((x) => x.padre)) {
    const idPadre = idExistente.get(s.padre!);
    if (idPadre) {
      if (archivado.get(idPadre)) continue;
      if (tomar(`s|${idPadre}|${normalizar(s.nombre)}`)) continue;
      elementos.push({ def: s, grupo: null, padre: { id: idPadre } });
    } else if (elementos.some((x) => x.def.clave === s.padre)) {
      elementos.push({ def: s, grupo: null, padre: { clave: s.padre! } }); // su item también es nuevo
    }
    // Si el item ya existía pero no se emparejó (o su grupo se archivó), no se le agrega nada.
  }

  const pasos = planPasos(def, t.entregables ?? [], t.opcionesFase);

  const vacio = !grupos.length && !gruposRenombrados.length && !columnas.length && !roles.length && !renombradas.length && !etiquetas.length
    && !orden.length && !elementos.length && !pasos.length;
  return { grupos, gruposRenombrados, columnas, roles, etiquetas, renombradas, orden, elementos, pasos, avisos, columnaExistente, vacio };
}

/**
 * Los PASOS de los entregables que ya existen, como en la plantilla (2026-12-30, pedido del usuario). Los pasos se copian de la lista del paquete
 * (desarrollo, innovación u otro) UNA vez, al marcar el item como «Entregable»: lo que se edita después en esa lista no les llegaba. Ahora, en cada
 * entregable vigente (también los que ya arrancaron):
 *   · ORDEN: los pasos que conservan el nombre de un paso de la plantilla (sin tildes ni mayúsculas) quedan en el orden de la plantilla, en los
 *     mismos lugares que ocupan hoy; los que el equipo agregó o renombró no se mueven (como las columnas);
 *   · FASE: la del paso en la plantilla, solo en los pasos que no tienen ninguna (la que eligió el equipo se respeta) y si la columna tiene esa opción.
 * No agrega ni quita pasos (uno que el PM renombró volvería repetido) ni toca status, fechas, CPM ni responsables. Devuelve solo los que cambian.
 */
export function planPasos(def: DefinicionTablero, entregables: readonly EntregableTablero[], opcionesFase: readonly string[] | null | undefined): CambioPasos[] {
  const fases = new Set(opcionesFase ?? []);
  return entregables.flatMap((e) => {
    const actuales = [...e.pasos].sort(porOrden); // como se ven en pantalla
    // Pareja de cada paso de la plantilla: el primero del entregable con su nombre que aún no se emparejó.
    const tomados = new Set<string>();
    const parejas: { fase?: FasePaso; paso: PasoTablero }[] = [];
    for (const p of pasosDelPaquete(def, e.paquete)) {
      const x = actuales.find((y) => !tomados.has(y.id) && normalizar(y.nombre) === normalizar(p.nombre));
      if (x) { tomados.add(x.id); parejas.push({ fase: p.fase, paso: x }); }
    }
    // Los emparejados ocupan los mismos lugares que hoy, pero en el orden de la plantilla.
    let k = 0;
    const deseado = actuales.map((y) => (tomados.has(y.id) ? parejas[k++].paso : y));
    const movidos = deseado.filter((y, i) => y.id !== actuales[i].id).length;
    // Se reparten los mismos valores de `orden` (así solo cambian los que se mueven); si alguno está repetido, se numeran 0, 1, 2…
    const valores = actuales.map((y) => y.orden);
    const repetidos = new Set(valores).size !== valores.length;
    const orden = movidos
      ? deseado.flatMap((y, i) => { const n = repetidos ? i : valores[i]; return y.orden === n ? [] : [{ id: y.id, orden: n }]; })
      : [];
    const fase = parejas.flatMap(({ fase: f, paso }) => (f && !paso.fase && fases.has(f) ? [{ id: paso.id, nombre: paso.nombre, fase: f }] : []));
    return orden.length || fase.length ? [{ elementoId: e.id, entregable: e.nombre, movidos, orden, fase }] : [];
  });
}

export interface ResumenPlan {
  grupos: string[];
  /** Grupos que pasan a llamarse como en la plantilla. */
  gruposRenombrados: { de: string; a: string }[];
  columnas: { nivel: Nivel; titulo: string }[];
  roles: { titulo: string; rol: string }[];
  /** Columnas que pasan a llamarse como en la plantilla. */
  renombradas: { nivel: Nivel; de: string; a: string }[];
  etiquetas: { nivel: Nivel; titulo: string; agregadas: string[]; renombradas: { de: string; a: string }[]; ajustadas: string[]; fusionadas: { de: string; a: string }[]; quitadas: string[] }[];
  /** Cuántas columnas cambian de lugar, por nivel. */
  reordenadas: { item: number; sub: number };
  items: number;
  subelementos: number;
  /** Entregables cuyos pasos cambian: cuántos pasos cambian de lugar y cuántos reciben su Fase. */
  pasos: { entregable: string; movidos: number; conFase: number }[];
  /** Algunos nombres, para que quien confirma vea qué se va a agregar. */
  ejemplos: string[];
  avisos: string[];
  vacio: boolean;
}

export function resumenPlan(p: PlanActualizacion): ResumenPlan {
  const items = p.elementos.filter((e) => !e.def.padre);
  return {
    grupos: p.grupos.map((g) => g.titulo),
    gruposRenombrados: p.gruposRenombrados.map((g) => ({ de: g.de, a: g.a })),
    columnas: p.columnas.map((c) => ({ nivel: c.nivel, titulo: c.titulo })),
    roles: p.roles.map((r) => ({ titulo: r.titulo, rol: r.rol })),
    renombradas: p.renombradas.map((r) => ({ nivel: r.nivel, de: r.de, a: r.a })),
    etiquetas: p.etiquetas.map((x) => ({ nivel: x.nivel, titulo: x.titulo, agregadas: x.agregadas, renombradas: x.renombradas, ajustadas: x.ajustadas, fusionadas: x.fusionadas, quitadas: x.quitadas })),
    reordenadas: { item: p.orden.filter((o) => o.nivel === "item").length, sub: p.orden.filter((o) => o.nivel === "sub").length },
    items: items.length,
    subelementos: p.elementos.length - items.length,
    pasos: p.pasos.map((x) => ({ entregable: x.entregable, movidos: x.movidos, conFase: x.fase.length })),
    ejemplos: items.slice(0, 6).map((e) => e.def.nombre),
    avisos: p.avisos,
    vacio: p.vacio,
  };
}
