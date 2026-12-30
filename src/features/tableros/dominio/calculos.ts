// Columnas CALCULADAS de un tablero (fórmula, espejo, archivo): su valor no se guarda, se arma con
// los demás valores del elemento, el directorio de personas, los tableros ligados y los archivos.
// Lo usan la UI (mostrar) y el adaptador de métricas (una fórmula puede ser la Fecha límite o el
// Costo). Lógica PURA.

import { tipoColumna } from "./tipos-columna";
import { etiquetaStatus, type ConfigStatus } from "./tipos-columna/status";
import type { ConfigDropdown } from "./tipos-columna/dropdown";
import type { ConfigFormula } from "./tipos-columna/formula";
import type { ConfigEspejo } from "./tipos-columna/espejo";
import type { ConfigRelacion } from "./tipos-columna/relacion";
import { alertasDe } from "./alertas";
import { avisoCpm, cpmCalculado, esHito } from "./reglas-cpm";
import { faltaPeriodo, textoTarea, traslapesDe, type Asignacion, type Traslape } from "./carga";
import { costoPorHoras } from "./costo-horas";
import { calcularCronograma, diasHabiles, faltantesDeCosto, sobrecosto, sumarCronogramas, type Cronograma, type EntradaCronograma } from "./costo-cronograma";
import { fecha } from "./tipos-columna/fecha";
import type { ConfigCostoCpm } from "./tipos-columna/costo-cpm";
import { fechaValida } from "./tipos-columna/tipo";
import { timeline, type Rango } from "./tipos-columna/timeline";
import { numero } from "./tipos-columna/numero";
import { campoDeClaveEspejo } from "./directorio-campos";
import { analizar, ErrorFormula, evaluar, hoyLocal, referencias, type Nodo, type ValorF } from "./formulas";
import { codigosEdt } from "./tipos-columna/wbs";
import { statusDe } from "./barra-timeline";
import type { Columna, Elemento, Grupo, Nivel, TableroCompleto } from "./tablero";

export interface PersonaCalc {
  nombre: string;
  tld?: string | null;
  rol?: string | null;
  email?: string | null;
  grupo?: string | null;
  hrsMes?: number | null;
  /** Costo por hora de su rol (Directorio → «Costo Hora»); solo llega si el tablero lo usa (columna «Costo por horas»). */
  costoHora?: number | null;
  /** Campos propios del directorio: { id del campo: valor } (ver dominio/directorio-campos.ts). */
  extra?: Record<string, unknown> | null;
}

/** Un tablero ligado por una columna Relación (solo lo que el usuario puede ver). */
export interface TableroLigado {
  nombre: string;
  columnas: Columna[];
  elementos: { id: string; nombre: string; valores: Record<string, unknown> }[];
}

export interface ArchivoCalc { id: string; elementoId: string; columnaId: string | null; nombre: string }

export interface ContextoCalculo {
  personas: Map<string, PersonaCalc>;
  ligados?: Record<string, TableroLigado>;
  archivos?: ArchivoCalc[];
  /** Columnas «Calculada por la app»: { elementoId: { columnaId: valor } } (las arma el servidor, datos/calculadas-app.ts). */
  valoresApp?: Record<string, Record<string, unknown>>;
  hoy?: string;
  /** Las tareas abiertas de TODOS los proyectos (dominio/carga.ts), con las de este tablero ya al día. Con ella se revisa la carga
   *  de los Responsables (alertas «sin CPM» y «riesgo por sobrecarga»); sin ella (métricas, servidor) no se revisa. */
  carga?: Asignacion[];
}

/** { elementoId: { columnaId: valor calculado } } — más los errores de fórmula por columna. */
export interface Calculados {
  valores: Map<string, Record<string, unknown>>;
  /** Celdas que no se guardan a mano porque salen de otras (las Horas de un item con subelementos): `${elementoId}:${columnaId}`. */
  derivadas: Set<string>;
  /** Costos por CPM que pasaron de lo planeado: `${elementoId}:${columnaId}` → cuánto (se pintan en rojo). */
  sobrecostos: Map<string, number>;
  /** Alertas de cada elemento (dominio/alertas.ts), con o sin columna «Alertas»: elementoId → avisos (solo los que tienen alguno). */
  alertas: Map<string, string[]>;
  /**
   * Lo que le falta a un elemento para que se le calcule el costo (dominio/costo-cronograma.ts · faltantesDeCosto): elementoId → avisos.
   * Solo en los niveles con una columna «Costo por CPM» u «Horas plan», y no en un item con subelementos (su costo es la suma de ellos).
   */
  faltanCosto: Map<string, string[]>;
  /** Horas plan, costo plan y costo de cada elemento al que se le calculó (los items con subelementos, la suma de ellos). */
  cronogramas: Map<string, Cronograma>;
  /** Con ctx.carga: los Responsables de cada elemento que tienen OTRAS tareas en su mismo periodo (solo los que tienen alguno). */
  traslapes: Map<string, Traslape[]>;
  /** Lo que hoy está mal en el CPM de cada elemento (dominio/reglas-cpm.ts · avisoCpm; se pinta en rojo en su celda): solo los que tienen algo. */
  avisosCpm: Map<string, string>;
  errores: Map<string, string>;
}

/** Nombre por defecto de cada dato del costo, si su nivel no tiene la columna. */
const NOMBRE_DATO_COSTO: Record<string, string> = {
  plan: "CPM", horas_dia: "Horas por día", responsable: "Responsable", fin_real: "Fecha Done", nueva_fecha_limite: "Nueva fecha límite",
};

const ERROR_CICLO = "La fórmula se usa a sí misma (directa o indirectamente)";
const textoFecha = (iso: string) => fecha.valor.texto(iso, {});

/** Valida una fórmula (ya con ids) contra las columnas de su nivel. null = está bien. */
export function errorFormula(expresion: string, nivel: Nivel, columnas: Columna[], columnaId?: string): string | null {
  let arbol: Nodo;
  try { arbol = analizar(expresion); } catch (e) { return e instanceof ErrorFormula ? e.message : "Fórmula inválida"; }
  const mismas = columnas.filter((c) => c.nivel === nivel);
  for (const ref of referencias(arbol)) {
    if (ref === "nombre") continue;
    if (ref === columnaId) return ERROR_CICLO;
    if (!mismas.some((c) => c.id === ref)) return "Usa una columna que no existe en este nivel";
  }
  // Ciclos indirectos: A usa B y B usa A.
  const usos = new Map<string, string[]>();
  for (const c of mismas) {
    if (c.tipo !== "formula") continue;
    const expr = c.id === columnaId ? expresion : (c.config as ConfigFormula | undefined)?.expresion ?? "";
    try { usos.set(c.id, referencias(analizar(expr))); } catch { usos.set(c.id, []); }
  }
  if (columnaId && !usos.has(columnaId)) usos.set(columnaId, referencias(arbol));
  const visitando = new Set<string>();
  const ciclo = (id: string): boolean => {
    if (visitando.has(id)) return true;
    visitando.add(id);
    const r = (usos.get(id) ?? []).some(ciclo);
    visitando.delete(id);
    return r;
  };
  return columnaId && ciclo(columnaId) ? ERROR_CICLO : null;
}

export function calcularTablero(t: Pick<TableroCompleto, "columnas" | "elementos"> & { grupos?: Grupo[] }, ctx: ContextoCalculo): Calculados {
  const hoy = ctx.hoy ?? hoyLocal();
  // Código EDT (3.2.1): solo se arma si el tablero tiene una columna de ese tipo.
  const edt = t.columnas.some((c) => c.tipo === "wbs") ? codigosEdt(t.grupos ?? [], t.elementos) : new Map<string, string>();
  const errores = new Map<string, string>();
  const arboles = new Map<string, Nodo | null>();
  for (const c of t.columnas) {
    if (c.tipo !== "formula") continue;
    const expr = (tipoColumna("formula")!.config.validar(c.config) as ConfigFormula).expresion;
    if (!expr.trim()) { arboles.set(c.id, null); continue; }
    try { arboles.set(c.id, analizar(expr)); } catch (e) { arboles.set(c.id, null); errores.set(c.id, e instanceof Error ? e.message : "Fórmula inválida"); }
  }
  const archivosPor = new Map<string, ArchivoCalc[]>();
  for (const a of ctx.archivos ?? []) archivosPor.set(`${a.elementoId}:${a.columnaId}`, [...(archivosPor.get(`${a.elementoId}:${a.columnaId}`) ?? []), a]);

  const nivelDe = (e: Elemento): Nivel => (e.parentId ? "sub" : "item");
  const valores = new Map<string, Record<string, unknown>>();
  const elementoPorId = new Map(t.elementos.map((x) => [x.id, x]));
  const derivadas = new Set<string>();
  const sobrecostos = new Map<string, number>();
  const alertas = new Map<string, string[]>();
  const faltanCosto = new Map<string, string[]>();
  const traslapes = new Map<string, Traslape[]>();
  const avisosCpm = new Map<string, string>();
  const tareaPorElemento = new Map((ctx.carga ?? []).map((a) => [a.elementoId, a]));
  const cronogramas = new Map<string, Cronograma>(); // horas y costo por CPM de cada elemento (los subelementos se calculan antes que su item)
  const subsDe = new Map<string, Elemento[]>();
  for (const x of t.elementos) if (x.parentId) subsDe.set(x.parentId, [...(subsDe.get(x.parentId) ?? []), x]);
  /** Roles de horas que en un item con subelementos son la SUMA de los de sus subelementos (Horas y Horas plan). */
  const ROLES_SUMA = ["esfuerzo_real", "esfuerzo_plan"];
  /** La columna de un rol en un nivel (la primera viva). */
  const colDeRol = (nivel: Nivel, rol: string) => t.columnas.find((c) => c.nivel === nivel && c.rol === rol);
  // El CPM de un elemento con subelementos con CPM se calcula de ellos (2026-12-30, dominio/reglas-cpm.ts · cpmCalculado): la celda lo
  // muestra sin dejar editarlo, y «Days» y el costo por CPM usan ese, aunque lo guardado todavía no esté al día.
  const cpmDeSubs = new Map<string, Rango>();
  for (const x of t.elementos) {
    if (x.parentId) continue;
    const calculado = cpmCalculado(t.columnas, x, subsDe.get(x.id));
    if (calculado) cpmDeSubs.set(x.id, calculado);
  }
  const planDe = (x: Elemento | undefined, nivel: Nivel): Rango | null => {
    if (x && nivel === "item" && cpmDeSubs.has(x.id)) return cpmDeSubs.get(x.id)!;
    const c = colDeRol(nivel, "plan");
    return x && c ? timeline.valor.validar(x.valores[c.id], {}) : null;
  };

  // Los subelementos primero: el costo por CPM de un item con subelementos suma el de ellos.
  const enOrden = [...t.elementos.filter((x) => x.parentId), ...t.elementos.filter((x) => !x.parentId)];
  for (const e of enOrden) {
    const cols = t.columnas.filter((c) => c.nivel === nivelDe(e));
    const porId = new Map(cols.map((c) => [c.id, c]));
    const hechos: Record<string, unknown> = {};
    const enCurso = new Set<string>();

    /**
     * Las Horas (rol «Esfuerzo real») y las Horas plan (rol «Esfuerzo planeado») de un item con subelementos son la SUMA de las de sus subelementos, no un dato propio.
     * undefined = no aplica (subelemento, item sin subelementos, columna importada de Monday o sin columna de Horas en los subelementos).
     */
    const sumaDeSubs = (c: Columna): number | null | undefined => {
      // Las «Horas por día» no se suman: un item con subelementos no las lleva (sus Horas plan y su costo salen de los subelementos).
      if (!e.parentId && c.nivel === "item" && c.rol === "horas_dia" && c.tipo === "numero" && !c.mondayColumnId && subsDe.get(e.id)?.length) return null;
      if (e.parentId || c.nivel !== "item" || !c.rol || !ROLES_SUMA.includes(c.rol) || c.tipo !== "numero" || c.mondayColumnId) return undefined;
      const subs = subsDe.get(e.id);
      const colSub = colDeRol("sub", c.rol);
      if (!subs?.length || !colSub) return undefined;
      let total = 0;
      let hay = false;
      for (const s of subs) {
        const n = numero.valor.validar(s.valores[colSub.id], numero.config.defecto);
        if (n !== null) { total += n; hay = true; }
      }
      return hay ? Math.round(total * 1e6) / 1e6 : null;
    };

    /**
     * «Days» (2026-12-21): no se captura, son los días hábiles que lleva el elemento según SU CPM (que se edita a mano), inicio y fin
     * incluidos. Igual en un item, un item con subelementos (su CPM sale de ellos) o un subelemento. Sin CPM, vacío.
     * undefined = no aplica (columna de otro rol o de otro nivel).
     */
    const diasDelCpm = (c: Columna): number | null | undefined => {
      if (c.rol !== "dias_plan" || c.tipo !== "numero" || c.nivel !== nivelDe(e)) return undefined;
      const plan = planDe(e, c.nivel);
      return plan ? diasHabiles(plan.desde, plan.hasta) : null;
    };

    /** Valor "crudo" de una columna (guardado o calculado). */
    const valor = (c: Columna): unknown => {
      if (!tipoColumna(c.tipo)?.calculado) {
        if (c.rol === "plan" && c.tipo === "timeline" && c.nivel === "item" && cpmDeSubs.has(e.id)) {
          derivadas.add(`${e.id}:${c.id}`);
          hechos[c.id] = cpmDeSubs.get(e.id);
          return hechos[c.id];
        }
        const dias = diasDelCpm(c);
        if (dias !== undefined) {
          derivadas.add(`${e.id}:${c.id}`);
          hechos[c.id] = dias;
          return dias;
        }
        const suma = sumaDeSubs(c);
        if (suma === undefined) return e.valores[c.id];
        derivadas.add(`${e.id}:${c.id}`);
        hechos[c.id] = suma;
        return suma;
      }
      if (c.id in hechos) return hechos[c.id];
      if (enCurso.has(c.id)) { errores.set(c.id, ERROR_CICLO); return null; }
      enCurso.add(c.id);
      let v: unknown = null;
      try {
        if (c.tipo === "formula") v = calcularFormula(c);
        else if (c.tipo === "espejo") v = calcularEspejo(c);
        else if (c.tipo === "archivo") v = (archivosPor.get(`${e.id}:${c.id}`) ?? []).map((a) => a.id);
        else if (c.tipo === "app") v = ctx.valoresApp?.[e.id]?.[c.id] ?? null;
        else if (c.tipo === "alertas") v = alertasDelElemento();
        else if (c.tipo === "costo_horas") v = calcularCostoHoras();
        else if (c.tipo === "horas_plan") v = cronograma().horasPlan;
        else if (c.tipo === "costo_cpm") v = calcularCostoCpm(c);
        else if (c.tipo === "wbs") v = edt.get(e.id) ?? null;
      } finally { enCurso.delete(c.id); }
      const tipo = tipoColumna(c.tipo)!;
      const ok = v === null || v === undefined ? null : tipo.valor.validar(v, tipo.config.validar(c.config));
      hechos[c.id] = ok;
      return ok;
    };

    /** Valor de una columna tal como lo ve una fórmula. */
    const valorParaFormula = (ref: string): ValorF => {
      if (ref === "nombre") return e.nombre;
      const c = porId.get(ref);
      if (!c) return null;
      const v = valor(c);
      if (v === null || v === undefined) return null;
      const config = tipoColumna(c.tipo)?.config.validar(c.config);
      switch (c.tipo) {
        case "numero": case "fecha": case "texto": case "checkbox": return v as ValorF;
        case "timeline": return v as ValorF;
        case "status": return etiquetaStatus(config as ConfigStatus, v as string)?.texto ?? null;
        case "dropdown": return (v as string[]).map((id) => (config as ConfigDropdown).opciones.find((o) => o.id === id)?.texto).filter(Boolean).join(", ");
        case "persona": return (v as string[]).map((id) => ctx.personas.get(id)?.nombre ?? "").filter(Boolean).join(", ");
        case "relacion": return nombresLigados(c, v as string[]).join(", ");
        case "archivo": return (v as string[]).length;
        default: return typeof v === "number" || typeof v === "string" ? v : null;
      }
    };

    const calcularFormula = (c: Columna): unknown => {
      const arbol = arboles.get(c.id);
      if (!arbol) return null;
      try {
        return evaluar(arbol, valorParaFormula, hoy);
      } catch (err) {
        errores.set(c.id, err instanceof Error ? err.message : "Error en la fórmula");
        return null;
      }
    };

    /** Las alertas del elemento (dominio/alertas.ts): CPM del subelemento fuera del padre y fecha límite vencida con status que no avanza. */
    const calcularAlertas = (): string[] => {
      const nivel = nivelDe(e);
      const plan = planDe(e, nivel);
      const colFecha = colDeRol(nivel, "fecha_limite");
      const colStatus = colDeRol(nivel, "status");
      const limite = colFecha ? valor(colFecha) : null;
      const idStatus = colStatus ? valor(colStatus) : null;
      const etiqueta = colStatus && typeof idStatus === "string" ? etiquetaStatus(tipoColumna("status")!.config.validar(colStatus.config) as ConfigStatus, idStatus) : undefined;
      const avisos = alertasDe({
        esSub: nivel === "sub", plan,
        planPadre: e.parentId ? planDe(elementoPorId.get(e.parentId), "item") : null,
        fechaLimite: (typeof limite === "string" && limite) || plan?.hasta || null,
        status: etiqueta?.texto ?? null, hoy,
        esHito: esHito(t.columnas, e),
        ...(ctx.carga ? revisarCarga(ctx.carga) : {}),
      });
      return avisos;
    };
    /** Carga del Responsable (dominio/carga.ts): sin CPM no se puede revisar; con CPM, ¿se cruza con otras tareas suyas? */
    const revisarCarga = (carga: Asignacion[]) => {
      const propia = tareaPorElemento.get(e.id);
      if (!propia) return { faltaPeriodo: faltaPeriodo(t.columnas, e, subsDe.get(e.id)) };
      const cruces = traslapesDe(carga, e.id, propia.personas, propia, hoy);
      if (cruces.length) traslapes.set(e.id, cruces);
      return {
        traslapes: cruces.map((x) => ({
          persona: ctx.personas.get(x.personaId)?.nombre ?? "Una persona",
          tareas: x.tareas.map((a) => textoTarea(a, a.tableroId !== propia.tableroId)),
        })),
      };
    };
    let avisos: string[] | null = null;
    const alertasDelElemento = (): string[] => (avisos ??= calcularAlertas());

    /** Horas del elemento (rol «Esfuerzo real») × costo por hora del rol de su Responsable (dominio/costo-horas.ts). */
    const calcularCostoHoras = (): number | null => {
      const nivel = nivelDe(e);
      const colHoras = colDeRol(nivel, "esfuerzo_real");
      const colResp = colDeRol(nivel, "responsable");
      if (!colHoras || !colResp) return null;
      const ids = valor(colResp);
      const tarifas = Array.isArray(ids) ? ids.map((id) => ctx.personas.get(String(id))?.costoHora) : [];
      return costoPorHoras(valor(colHoras), tarifas);
    };

    /**
     * Horas plan, costo plan y costo con fechas reales de ESTE elemento (dominio/costo-cronograma.ts). Un item con subelementos suma los de ellos
     * (por eso se calculan primero los subelementos). Una sola vez por elemento.
     */
    const cronograma = (): Cronograma => {
      const hecho = cronogramas.get(e.id);
      if (hecho) return hecho;
      const subs = e.parentId ? undefined : subsDe.get(e.id);
      const r = subs?.length
        ? sumarCronogramas(subs.map((s) => cronogramas.get(s.id)).filter((x): x is Cronograma => !!x))
        : calcularCronograma(entradaCronograma());
      cronogramas.set(e.id, r);
      return r;
    };

    /** Lo que entra al costo por cronograma de un elemento SIN subelementos (sus propias columnas). */
    const entradaCronograma = (): EntradaCronograma => {
      const nivel = nivelDe(e);
      const leer = (rol: string): unknown => { const c = colDeRol(nivel, rol); return c ? valor(c) : null; };
      const ids = leer("responsable");
      return {
        horasDia: numero.valor.validar(leer("horas_dia"), numero.config.defecto),
        plan: timeline.valor.validar(leer("plan"), {}), nuevaFecha: fechaValida(leer("nueva_fecha_limite")), fechaDone: fechaValida(leer("fin_real")),
        tarifas: Array.isArray(ids) ? ids.map((id) => ctx.personas.get(String(id))?.costoHora) : [],
        // Lo que sigue abierto (sin Fecha Done y sin Status «hecho») y ya pasó su fin sigue sumando costo hasta hoy.
        hoy, cerrado: statusDe(t.columnas, e)?.categoria === "hecho",
      };
    };

    /** Los avisos de lo que le falta al elemento para calcularle el costo, con los títulos de sus columnas. */
    const faltantesDelCosto = (): string[] => {
      const nivel = nivelDe(e);
      const x = entradaCronograma();
      const titulo = (rol: string) => `«${colDeRol(nivel, rol)?.titulo ?? NOMBRE_DATO_COSTO[rol]}»`;
      return faltantesDeCosto(x).map((f) => {
        if (f === "plan") return `Sin ${titulo("plan")}: sin él no hay horas plan ni costo.`;
        if (f === "horas_dia") return `Sin ${titulo("horas_dia")}.`;
        if (f === "responsable") return `Sin ${titulo("responsable")}.`;
        if (f === "costo_hora") return `El rol de su ${titulo("responsable")} no tiene Costo Hora en el Directorio.`;
        const fin = (x.fechaDone ?? x.nuevaFecha)!;
        return `${titulo(x.fechaDone ? "fin_real" : "nueva_fecha_limite")} (${textoFecha(fin)}) es anterior al inicio del ${titulo("plan")} (${textoFecha(x.plan!.desde)}): el costo queda en 0.`;
      });
    };

    /** «Costo por CPM»: el plan, o el costo con las fechas reales (y si pasa del plan, queda marcado como sobrecosto). */
    const calcularCostoCpm = (c: Columna): number | null => {
      const cr = cronograma();
      const modo = (tipoColumna("costo_cpm")!.config.validar(c.config) as ConfigCostoCpm).modo;
      if (modo === "plan") return cr.costoPlan;
      const exceso = sobrecosto(cr);
      if (exceso > 0) sobrecostos.set(`${e.id}:${c.id}`, exceso);
      return cr.costo;
    };

    const nombresLigados = (c: Columna, ids: string[]): string[] => {
      const ligado = ctx.ligados?.[(c.config as ConfigRelacion | undefined)?.tableroId ?? ""];
      return ids.map((id) => ligado?.elementos.find((x) => x.id === id)?.nombre ?? "").filter(Boolean);
    };

    const calcularEspejo = (c: Columna): unknown => {
      const { columna, campo } = tipoColumna("espejo")!.config.validar(c.config) as ConfigEspejo;
      const origen = porId.get(columna);
      if (!origen || !campo) return null;
      const ids = (valor(origen) as string[] | null) ?? [];
      let partes: (string | number)[] = [];
      if (origen.tipo === "persona") {
        const campoPropio = campoDeClaveEspejo(campo);
        partes = ids.map((id) => {
          const p = ctx.personas.get(id);
          if (!campoPropio) return p?.[campo as Exclude<keyof PersonaCalc, "extra">];
          const v = p?.extra?.[campoPropio];
          return typeof v === "string" || typeof v === "number" ? v : null;
        }).filter((x): x is string | number => x !== null && x !== undefined && x !== "");
      } else if (origen.tipo === "relacion") {
        const ligado = ctx.ligados?.[(origen.config as ConfigRelacion | undefined)?.tableroId ?? ""];
        const destino = ligado?.columnas.find((x) => x.id === campo);
        partes = ids.flatMap((id) => {
          const el = ligado?.elementos.find((x) => x.id === id);
          if (!el) return [];
          if (campo === "nombre") return [el.nombre];
          if (!destino) return [];
          const tipo = tipoColumna(destino.tipo);
          const config = tipo?.config.validar(destino.config);
          const v = tipo && el.valores[destino.id] != null ? tipo.valor.validar(el.valores[destino.id], config) : null;
          if (v === null || v === undefined || !tipo) return [];
          return [tipo.valor.texto(v, config, { nombrePersona: (p) => ctx.personas.get(p)?.nombre })];
        });
      }
      if (!partes.length) return null;
      return partes.length === 1 && typeof partes[0] === "number" ? partes[0] : partes.join(", ");
    };

    for (const c of cols) if (tipoColumna(c.tipo)?.calculado || (c.rol && (ROLES_SUMA.includes(c.rol) || c.rol === "horas_dia" || c.rol === "dias_plan" || c.rol === "plan"))) valor(c);
    valores.set(e.id, hechos);

    const avisosE = alertasDelElemento();
    if (avisosE.length) alertas.set(e.id, avisosE);
    const cpmMal = avisoCpm(t.columnas, e, { padre: e.parentId ? elementoPorId.get(e.parentId) ?? null : null, subs: subsDe.get(e.id) ?? [] });
    if (cpmMal) avisosCpm.set(e.id, cpmMal);
    // Faltantes del costo: solo donde hay costo por cronograma y el elemento lleva el suyo propio (un item con subelementos suma los de ellos).
    if (cols.some((c) => c.tipo === "costo_cpm" || c.tipo === "horas_plan") && !(!e.parentId && subsDe.get(e.id)?.length)) {
      const faltas = faltantesDelCosto();
      if (faltas.length) faltanCosto.set(e.id, faltas);
    }
  }
  return { valores, errores, derivadas, sobrecostos, alertas, faltanCosto, cronogramas, traslapes, avisosCpm };
}

/** El valor de una celda: el calculado si la columna es calculada, si no el guardado. */
export function valorDeCelda(calc: Calculados, e: Elemento, c: Columna): unknown {
  if (tipoColumna(c.tipo)?.calculado || calc.derivadas.has(`${e.id}:${c.id}`)) return calc.valores.get(e.id)?.[c.id] ?? null;
  return e.valores[c.id];
}
