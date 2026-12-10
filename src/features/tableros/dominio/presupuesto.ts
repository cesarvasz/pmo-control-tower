// PMIS · Presupuesto y costo real de un proyecto (tablero). Lógica PURA: validación de lo que escribe el usuario y las cuentas.
//   · Presupuesto (BAC): partidas por categoría y fase. Un borrador se edita; el aprobado vigente no se toca (se hace otra versión).
//   · Costo real = RH + directos. RH = lo que calcula la columna «Costo» (rol `costo`: horas por día × días hábiles × costo por hora), nunca se
//     captura a mano (PMIS_ARCHITECTURE_PLAN.md, D13). El RH REAL cuenta solo lo terminado (con Fecha Done); el PROYECTADO suma todo, también lo
//     que falta. Directos = costos que no son horas (licencias, servicios…), solo los VALIDADOS.
//   · Alertas de consumo al 80, 90 y 100 % del presupuesto aprobado.

import { calcularTablero, valorDeCelda, type ContextoCalculo } from "./calculos";
import type { Columna, Elemento, Grupo } from "./tablero";

export const FASES_PRESUPUESTO = ["V", "A", "L", "O", "R"] as const;
export type FasePresupuesto = (typeof FASES_PRESUPUESTO)[number];
export const MAX_PARTIDAS = 200;
export const MAX_MONTO = 1_000_000_000;

export interface CategoriaCosto { clave: string; etiqueta: string; esRh: boolean; orden: number }
export interface Partida { categoria: string; fase: FasePresupuesto | null; horas: number | null; monto: number }
export type EstadoPresupuesto = "borrador" | "aprobado" | "reemplazado";
export interface Presupuesto {
  id: string; version: number; estado: EstadoPresupuesto; montoTotal: number; nota: string | null; partidas: Partida[];
  creadoPor: string | null; creadoAt: string; aprobadoPor: string | null; aprobadoAt: string | null;
}
export type EstadoCosto = "registrado" | "validado" | "rechazado";
export interface CostoReal {
  id: string; categoria: string; fecha: string; monto: number; proveedor: string | null; documento: string | null; nota: string | null;
  estado: EstadoCosto; registradoPor: string | null; validadoPor: string | null; elementoId: string | null;
}

export class ErrorPresupuesto extends Error {}

const esObjeto = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const centavos = (n: number) => Math.round(n * 100) / 100;

/** Monto o cantidad: número o texto con coma; ≥ 0 y razonable, a 2 decimales. null = vacío. */
function leerNumero(v: unknown, etiqueta: string, { positivo = false } = {}): number | null {
  if (v === null || v === undefined || (typeof v === "string" && !v.trim())) return null;
  const n = typeof v === "number" ? v : Number(String(v).trim().replace(/,/g, "."));
  if (!Number.isFinite(n)) throw new ErrorPresupuesto(`${etiqueta}: no es un número`);
  if (n < 0 || (positivo && n === 0)) throw new ErrorPresupuesto(`${etiqueta}: debe ser ${positivo ? "mayor que" : "al menos"} 0`);
  if (n > MAX_MONTO) throw new ErrorPresupuesto(`${etiqueta}: es demasiado grande`);
  return centavos(n);
}

const texto = (v: unknown, max: number): string | null => (typeof v === "string" && v.trim() ? v.replace(/\s+/g, " ").trim().slice(0, max) : null);

/** Valida las partidas que manda el navegador. Las categorías deben existir; las de RH también valen en el presupuesto. */
export function validarPartidas(raw: unknown, categorias: CategoriaCosto[]): Partida[] {
  if (!Array.isArray(raw)) throw new ErrorPresupuesto("Partidas inválidas");
  if (raw.length > MAX_PARTIDAS) throw new ErrorPresupuesto(`Máximo ${MAX_PARTIDAS} partidas`);
  const claves = new Set(categorias.map((c) => c.clave));
  return raw.map((x, i) => {
    if (!esObjeto(x)) throw new ErrorPresupuesto(`Partida ${i + 1}: inválida`);
    const categoria = typeof x.categoria === "string" ? x.categoria : "";
    if (!claves.has(categoria)) throw new ErrorPresupuesto(`Partida ${i + 1}: categoría inválida`);
    const fase = x.fase === null || x.fase === undefined || x.fase === "" ? null : (FASES_PRESUPUESTO as readonly unknown[]).includes(x.fase) ? (x.fase as FasePresupuesto) : undefined;
    if (fase === undefined) throw new ErrorPresupuesto(`Partida ${i + 1}: fase inválida`);
    const monto = leerNumero(x.monto, `Partida ${i + 1}: monto`);
    if (monto === null) throw new ErrorPresupuesto(`Partida ${i + 1}: falta el monto`);
    const esRh = categorias.find((c) => c.clave === categoria)?.esRh;
    return { categoria, fase, horas: esRh ? leerNumero(x.horas, `Partida ${i + 1}: horas`) : null, monto };
  });
}

/** Valida un costo directo. Las categorías de RH NO se aceptan: las horas salen de horas × costo por hora (D13). */
export function validarCostoReal(raw: unknown, categorias: CategoriaCosto[], hoy: string): Omit<CostoReal, "id" | "estado" | "registradoPor" | "validadoPor"> {
  if (!esObjeto(raw)) throw new ErrorPresupuesto("Datos inválidos");
  const cat = categorias.find((c) => c.clave === raw.categoria);
  if (!cat) throw new ErrorPresupuesto("Categoría inválida");
  if (cat.esRh) throw new ErrorPresupuesto("Las horas de personas no se capturan aquí: salen de las horas × costo por hora del tablero");
  const fecha = typeof raw.fecha === "string" && /^\d{4}-\d{2}-\d{2}$/.test(raw.fecha) ? raw.fecha : null;
  if (!fecha || Number.isNaN(new Date(`${fecha}T00:00:00Z`).getTime())) throw new ErrorPresupuesto("Fecha inválida");
  if (fecha > hoy) throw new ErrorPresupuesto("La fecha no puede ser futura");
  const monto = leerNumero(raw.monto, "Monto", { positivo: true });
  if (monto === null) throw new ErrorPresupuesto("Falta el monto");
  const elementoId = typeof raw.elementoId === "string" && raw.elementoId ? raw.elementoId : null;
  return { categoria: cat.clave, fecha, monto, proveedor: texto(raw.proveedor, 120), documento: texto(raw.documento, 120), nota: texto(raw.nota, 500), elementoId };
}

// ── Cuentas ──────────────────────────────────────────────────────────────────

export interface ResumenPresupuesto {
  /** Presupuesto aprobado vigente (BAC); null = todavía no hay. */
  bac: number | null;
  rh: number;
  directos: number;
  real: number;
  /** RH de todo el tablero (terminado o no) + directos validados: hacia dónde va el costo. */
  proyectado: number;
  /** BAC − real. */
  restante: number | null;
  /** Real ÷ BAC en %, sin tope; null sin BAC (o BAC = 0). */
  consumidoPct: number | null;
  /** El umbral más alto cruzado: 80, 90 o 100; null = ninguno. */
  alerta: 80 | 90 | 100 | null;
  /** Directos registrados que aún no valida el PMO (no cuentan en el real). */
  porValidar: number;
}

export function resumenPresupuesto(bac: number | null, rh: number, costos: Pick<CostoReal, "monto" | "estado">[], rhProyectado: number = rh): ResumenPresupuesto {
  const directos = centavos(costos.filter((c) => c.estado === "validado").reduce((a, c) => a + c.monto, 0));
  const porValidar = centavos(costos.filter((c) => c.estado === "registrado").reduce((a, c) => a + c.monto, 0));
  const real = centavos(rh + directos);
  const pct = bac !== null && bac > 0 ? (real / bac) * 100 : null;
  return {
    bac, rh: centavos(rh), directos, real, proyectado: centavos(rhProyectado + directos), restante: bac === null ? null : centavos(bac - real),
    consumidoPct: pct === null ? null : Math.round(pct * 10) / 10,
    alerta: pct === null ? null : pct >= 100 ? 100 : pct >= 90 ? 90 : pct >= 80 ? 80 : null,
    porValidar,
  };
}

export interface CostoRh {
  /** Costo de TODO el tablero (terminado o no). */
  total: number;
  /** Solo lo terminado (con Fecha Done): el costo real. */
  terminado: number;
  porFase: Partial<Record<FasePresupuesto | "sin", number>>;
}

/**
 * Costo de RH del tablero = suma de la columna con rol «Costo» en el nivel MÁS BAJO: cada subelemento, y los items que no tienen
 * subelementos (el costo de un item con subelementos repite el de ellos: sumarlo sería contarlo dos veces).
 */
export function costoRhDeTablero(
  t: { columnas: Columna[]; elementos: Elemento[]; grupos: Grupo[] }, ctx: ContextoCalculo,
): CostoRh {
  const calc = calcularTablero(t, ctx);
  const col = (nivel: "item" | "sub") => t.columnas.find((c) => c.nivel === nivel && c.rol === "costo");
  const colItem = col("item");
  const colSub = col("sub");
  const colFin = (nivel: "item" | "sub") => t.columnas.find((c) => c.nivel === nivel && c.rol === "fin_real");
  const conSubs = new Set(t.elementos.filter((e) => e.parentId).map((e) => e.parentId!));
  const faseDe = new Map(t.grupos.map((g) => [g.id, g.fase]));
  const itemPorId = new Map(t.elementos.map((e) => [e.id, e]));
  const out: CostoRh = { total: 0, terminado: 0, porFase: {} };
  for (const e of t.elementos) {
    const esSub = !!e.parentId;
    if (!esSub && conSubs.has(e.id)) continue;
    const c = esSub ? colSub : colItem;
    if (!c) continue;
    const v = valorDeCelda(calc, e, c);
    if (typeof v !== "number" || !Number.isFinite(v)) continue;
    const grupoId = esSub ? itemPorId.get(e.parentId!)?.grupoId ?? null : e.grupoId;
    const fase: FasePresupuesto | "sin" = (grupoId ? faseDe.get(grupoId) : null) ?? "sin";
    out.total += v;
    const fin = colFin(esSub ? "sub" : "item");
    if (fin && typeof valorDeCelda(calc, e, fin) === "string") out.terminado += v;
    out.porFase[fase] = (out.porFase[fase] ?? 0) + v;
  }
  out.total = centavos(out.total);
  out.terminado = centavos(out.terminado);
  for (const k of Object.keys(out.porFase) as (keyof CostoRh["porFase"])[]) out.porFase[k] = centavos(out.porFase[k]!);
  return out;
}

/** Lo que devuelve el servidor para el panel «Presupuesto» de un tablero. */
export interface PanelPresupuesto {
  categorias: CategoriaCosto[];
  vigente: Presupuesto | null;
  borrador: Presupuesto | null;
  versiones: { id: string; version: number; estado: EstadoPresupuesto; montoTotal: number }[];
  costos: CostoReal[];
  rhPorFase: CostoRh["porFase"];
  resumen: ResumenPresupuesto;
}
