// Vista PÚBLICA de una prioridad de Gerencia General (/prioridad/<nombre>, 2026-12-29, decisión del usuario): otra plataforma
// enlaza cada prioridad por su NOMBRE y la vista se abre SIN sesión (cualquiera con el enlace la ve; solo los acuerdos se editan,
// también sin sesión, ver /api/prioridad-publica/acuerdos). Aquí va lo
// puro: buscar la prioridad por el texto del enlace, la forma de los datos que viajan al navegador y el paso de las fechas que
// se calculan en el servidor (UTC en Vercel) a la hora de Guatemala. El armado vive en prioridadPublicaServidor.ts.

import type { AvanceVsPlan, HitoPrioridad, MetasKpi } from "@/lib/prioridades";
import type { StatusPhase } from "@/lib/statusReportData";
import type { Acuerdo, ResponsableAcuerdo } from "@/features/tableros/dominio/acuerdos";
import type { RiesgoPrioridad } from "@/features/tableros/dominio/riesgos";

// ── Búsqueda por nombre ─────────────────────────────────────────────────

/** Nombre reducido a letras y números, sin tildes ni mayúsculas: «Air & Sea» → «airsea», «CEDI Sur» → «cedisur». */
export function compactoNombre(texto: string): string {
  return texto.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");
}

/** El texto para el enlace: «Air & Sea» → «air-sea», «FI BackOffice» → «fi-backoffice». */
export function slugPrioridad(texto: string): string {
  return texto.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}

/** Lo mínimo de una prioridad para buscarla. */
export interface PrioridadBuscable { id: string; nombre: string; corto: string }

export type BusquedaPrioridad<P> =
  | { prioridad: P }
  | { prioridad: null; motivo: "vacia" | "no-existe" | "varias"; opciones: P[] };

/** Desde cuántas letras se acepta el inicio del nombre («Cuentas» → «Cuentas regionales») y desde cuántas una parte de él
 *  («backoffice» → «Simplificar Backoffice»). Con menos, demasiadas prioridades empatan. */
const MIN_INICIO = 3;
const MIN_PARTE = 4;

/** Busca la prioridad del enlace, en este orden: su id; su nombre corto o su nombre completo exactos (en forma compacta, así
 *  «air-sea», «Air & Sea» y «AIR SEA» son lo mismo); la ÚNICA cuyo nombre empieza así; la ÚNICA que lo contiene. Si varias
 *  empatan no adivina: devuelve esas como opciones. */
export function buscarPrioridadPorNombre<P extends PrioridadBuscable>(prioridades: P[], texto: string): BusquedaPrioridad<P> {
  const crudo = texto.trim();
  const q = compactoNombre(crudo);
  if (!q) return { prioridad: null, motivo: "vacia", opciones: prioridades };

  const porId = prioridades.find((p) => p.id === crudo);
  if (porId) return { prioridad: porId };

  const nombres = (p: P) => [compactoNombre(p.corto), compactoNombre(p.nombre)].filter(Boolean);
  const pasos: [number, (n: string) => boolean][] = [
    [1, (n) => n === q],
    [MIN_INICIO, (n) => n.startsWith(q)],
    [MIN_PARTE, (n) => n.includes(q)],
  ];
  for (const [minimo, coincide] of pasos) {
    if (q.length < minimo) continue;
    const halladas = prioridades.filter((p) => nombres(p).some(coincide));
    if (halladas.length === 1) return { prioridad: halladas[0] };
    if (halladas.length > 1) return { prioridad: null, motivo: "varias", opciones: halladas };
  }
  return { prioridad: null, motivo: "no-existe", opciones: prioridades };
}

// ── Fechas: del servidor (UTC) a Guatemala ──────────────────────────────

/** Guatemala: UTC−6 todo el año (no tiene horario de verano). */
const DESFASE_GUATEMALA_MS = 6 * 60 * 60_000;

/** «Ahora» en Guatemala como fecha LOCAL del proceso: sus getDate/getHours son los de Guatemala aunque el servidor corra en UTC.
 *  Las cuentas de la app trabajan con fechas locales (today(), setHours…): con esto dan en el servidor lo mismo que en un
 *  navegador de Guatemala. */
export function ahoraGuatemalaLocal(ahora: Date = new Date()): Date {
  const g = new Date(ahora.getTime() - DESFASE_GUATEMALA_MS);
  return new Date(g.getUTCFullYear(), g.getUTCMonth(), g.getUTCDate(), g.getUTCHours(), g.getUTCMinutes(), g.getUTCSeconds(), g.getUTCMilliseconds());
}

/** «3:57 p. m.» en hora de Guatemala, de un instante ISO. A mano y no con Intl: el servidor (Node) y el navegador ponen espacios
 *  distintos antes de «p. m.» y la página, que se pinta en los dos, no coincidiría. */
export function horaGuatemala(iso: string): string {
  const g = new Date(Date.parse(iso) - DESFASE_GUATEMALA_MS);
  if (Number.isNaN(g.getTime())) return "—";
  const h = g.getUTCHours();
  return `${h % 12 || 12}:${String(g.getUTCMinutes()).padStart(2, "0")} ${h < 12 ? "a. m." : "p. m."}`;
}

/** AAAA-MM-DD de una fecha local. */
export function isoLocal(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** Una fecha LOCAL del servidor (con la hora de Guatemala en sus campos) → el instante de esa misma hora en Guatemala, para que el
 *  navegador la lea igual (25/01 00:00 sigue siendo 25/01 y no 24/01 18:00). En un servidor que ya corre en Guatemala no cambia. */
export function aInstanteGuatemala(d: Date): Date {
  return new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes(), d.getSeconds(), d.getMilliseconds())
    + DESFASE_GUATEMALA_MS);
}

/** aInstanteGuatemala en todas las fechas de un valor (arreglos y objetos simples, a cualquier profundidad). */
export function fechasAGuatemala<T>(valor: T): T {
  if (valor instanceof Date) return aInstanteGuatemala(valor) as T;
  if (Array.isArray(valor)) return valor.map((v) => fechasAGuatemala(v)) as T;
  if (valor && typeof valor === "object" && Object.getPrototypeOf(valor) === Object.prototype) {
    return Object.fromEntries(Object.entries(valor).map(([k, v]) => [k, fechasAGuatemala(v)])) as T;
  }
  return valor;
}

// ── Lo que recibe la página ─────────────────────────────────────────────

/** El CPM de un proyecto ligado: sus fases y entregables (las filas de nivel 0 y 1 del Status Card). */
export interface CpmPublico { id: string; codigo: string; nombre: string; phases: StatusPhase[]; hoy: string }

/** Lo que pinta la vista pública, ya calculado (los mismos números que /prioridades). Las fechas ya van en hora de Guatemala. Los
 *  acuerdos van aparte (AcuerdosPublicos): se editan desde la vista y se leen siempre al día, sin la copia de 1 min. */
export interface VistaPublica {
  prioridad: { id: string; nombre: string; corto: string; anio: number };
  sponsor: string[];
  pms: string[];
  pmDeLoLigado: boolean;
  salud: number | null;
  avance: AvanceVsPlan | null;
  resumen: string | null;
  metas: MetasKpi | null;
  hitos: HitoPrioridad[];
  riesgos: RiesgoPrioridad[];
  /** Hoy en Guatemala (AAAA-MM-DD): marca los vencidos y el trimestre de la meta. */
  hoyIso: string;
  cpm: CpmPublico[];
  /** Cuándo se armaron estos datos (ISO). */
  generadoAt: string;
}

/** Los acuerdos de la prioridad (al día) y las personas que se pueden elegir de responsable al registrar uno. */
export interface AcuerdosPublicos { acuerdos: Acuerdo[]; responsables: ResponsableAcuerdo[] }

/** Una prioridad para listarla como opción cuando el enlace no encuentra una sola. */
export interface OpcionPrioridad { nombre: string; corto: string; slug: string }

export type ResultadoVistaPublica =
  | { tipo: "ok"; vista: VistaPublica; acuerdos: AcuerdosPublicos }
  | { tipo: "no-encontrada"; texto: string; motivo: "vacia" | "no-existe" | "varias"; anio: number | null; opciones: OpcionPrioridad[] };
