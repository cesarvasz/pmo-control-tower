// Vista PÚBLICA de una prioridad de Gerencia General (/prioridad/<nombre>, 2026-12-29, decisión del usuario): otra plataforma
// enlaza cada prioridad por su NOMBRE y la vista se abre SIN sesión (cualquiera con el enlace la ve; solo los acuerdos se editan,
// también sin sesión, ver /api/prioridad-publica/acuerdos). Aquí va lo
// puro: buscar la prioridad por el texto del enlace, la forma de los datos que viajan al navegador y el paso de las fechas que
// se calculan en el servidor (UTC en Vercel) a la hora de Guatemala. El armado vive en prioridadPublicaServidor.ts.

import type { AvanceVsPlan, HitoPrioridad, MetasKpi, ResumenSemana } from "@/lib/prioridades";
import type { StatusPhase } from "@/lib/statusReportData";
import type { Clase } from "@/lib/claseProyecto";
import type { TipoPortafolio } from "@/lib/portafolio";
import { healthStatusFromIndex } from "@/lib/health";
import { spiTone } from "@/lib/reportTheme";
import { estadoAcuerdo, type Acuerdo, type EstadoAcuerdo, type ResponsableAcuerdo } from "@/features/tableros/dominio/acuerdos";
import { resumenRiesgos, type RiesgoPrioridad } from "@/features/tableros/dominio/riesgos";

// ── El enlace ───────────────────────────────────────────────────────────

/** El texto del enlace, decodificado (Next puede entregarlo aún con %20, %26…). */
export function textoDe(crudo: string): string {
  try { return decodeURIComponent(crudo); } catch { return crudo; }
}

/** ?anio=2027 (cuatro dígitos); cualquier otra cosa = el año por defecto. */
export function anioDe(valor: string | string[] | null | undefined): number | null {
  return typeof valor === "string" && /^\d{4}$/.test(valor) ? Number(valor) : null;
}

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

/** Un Proyecto o PML ligado a la prioridad, con su nota EVM (0–1; null sin dato), la misma que entra en la salud de la prioridad. */
export interface LigadoPublico {
  tipo: TipoPortafolio; codigo: string; nombre: string; pm: string; clase: Clase; evm: number | null; fase: string; completo: boolean;
}

/** Lo que pinta la vista pública, ya calculado (los mismos números que /prioridades). Las fechas ya van en hora de Guatemala. Los
 *  acuerdos van aparte (AcuerdosPublicos): se editan desde la vista y se leen siempre al día, sin la copia de 1 min. */
export interface VistaPublica {
  prioridad: { id: string; nombre: string; corto: string; anio: number };
  sponsor: string[];
  pms: string[];
  pmDeLoLigado: boolean;
  salud: number | null;
  /** Lo que da esa salud: cada Proyecto/PML ligado con su EVM (lo usa el enlace de datos). */
  ligados: LigadoPublico[];
  avance: AvanceVsPlan | null;
  /** El «Resumen de la semana» (solo números), con los riesgos ya contados. Hasta el 2026-12-30 era un texto y estos números iban
   *  en «metaSemana». */
  resumen: ResumenSemana;
  metas: MetasKpi | null;
  hitos: HitoPrioridad[];
  /** Los riesgos de los proyectos que cuentan (Proyectos Clase A), en todos sus estados (los filtros los abren por estado y responsable). */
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

// ── El enlace de datos (/prioridad/<nombre>/datos) ──────────────────────
// Lo mismo que muestra la vista, en JSON, para que otra página lo lea y lo pinte a su manera (2026-12-29, pedido del usuario):
// el EVM (de la prioridad y de cada Proyecto/PML), el Avance vs Plan, los acuerdos con su estado del día y cuántos riesgos tiene
// (2026-12-30). Solo lectura.

/** El color del semáforo, con los umbrales de la vista (EVM: 95 / 90 de toda la app; SPI: 0.9 / 0.8 del Status Card). */
export type SemaforoPublico = "verde" | "amarillo" | "rojo" | "sin-dato";
/** El texto que pone la vista en cada color del EVM. */
const TEXTO_SEMAFORO: Record<SemaforoPublico, string> = { verde: "En curso", amarillo: "En riesgo", rojo: "Atrasado", "sin-dato": "Sin dato" };

export interface EvmPublico {
  /** % entero (el que se ve); null si no hay con qué calcularlo. */
  porcentaje: number | null;
  semaforo: SemaforoPublico;
  /** «En curso», «En riesgo», «Atrasado» o «Sin dato», como en la vista. */
  estado: string;
}

export interface AvancePublico {
  /** Avance real y avance planificado a hoy, en % enteros (promedio de los proyectos ligados, como en el Status Card). */
  real: number;
  plan: number;
  /** real ÷ plan con dos decimales; null si a la fecha no tocaba avanzar nada. */
  spi: number | null;
  semaforo: SemaforoPublico;
}

export interface ProyectoPublico {
  tipo: "proyecto" | "pml";
  codigo: string;
  nombre: string;
  pm: string;
  clase: Clase;
  /** Fase en la que va. */
  fase: string;
  completo: boolean;
  evm: EvmPublico;
}

export interface AcuerdoPublico {
  id: string;
  acuerdo: string;
  responsable: string;
  /** Fecha de cumplimiento, AAAA-MM-DD. */
  fecha: string;
  /** El del día: «en curso», «en riesgo» (faltan 2 días o menos), «vencido», «cumplido» o «desestimado». */
  estado: EstadoAcuerdo;
  registradoPor: string;
  registradoAt: string;
  cerradoPor: string | null;
  cerradoAt: string | null;
}

export interface DatosPublicos {
  prioridad: { id: string; nombre: string; corto: string; anio: number; sponsor: string[]; pm: string[] };
  enlaces: { vista: string; datos: string };
  evm: EvmPublico;
  avance: AvancePublico | null;
  proyectos: ProyectoPublico[];
  acuerdos: {
    resumen: Record<"total" | "abiertos" | "enRiesgo" | "vencidos" | "cumplidos" | "desestimados", number>;
    /** Los abiertos primero (los que vencen antes arriba), después los cerrados. */
    lista: AcuerdoPublico[];
  };
  /** Cuántos riesgos tienen los proyectos ligados (solo los números; la lista se ve en la vista). */
  riesgos: RiesgosPublicos;
  /** Hoy en Guatemala (AAAA-MM-DD): con él se calcula el estado de los acuerdos y los riesgos vencidos. */
  hoy: string;
  /** Cuándo se calcularon el EVM, el avance y los riesgos (ISO; se recalculan a lo más cada minuto). Los acuerdos se leen al
   *  momento. */
  calculadoAt: string;
}

/** Los riesgos de los proyectos ligados, contados con las reglas del PMIS (dominio/riesgos.ts), como el bloque de la vista. */
export interface RiesgosPublicos {
  /** Todos, en cualquier estado. */
  total: number;
  /** Identificado o En mitigación: los que aún pueden pasar (el filtro «Pendientes» de la vista). */
  abiertos: number;
  /** Abiertos con la fecha planificada de mitigación ya pasada y sin fecha real. */
  vencidos: number;
  /** Los abiertos por criticidad (probabilidad × impacto): alta 6–9, media 3–4, baja 1–2. */
  porCriticidad: { alta: number; media: number; baja: number };
  mitigados: number;
  cerrados: number;
  /** El riesgo pasó: se gestiona como incidente. */
  materializados: number;
}

/** Cuenta los riesgos para el enlace de datos. `hoy` en AAAA-MM-DD. */
export function riesgosPublicos(riesgos: RiesgoPrioridad[], hoy: string): RiesgosPublicos {
  const r = resumenRiesgos(riesgos, hoy);
  return {
    total: riesgos.length,
    abiertos: r.abiertos.length,
    vencidos: r.vencidos,
    porCriticidad: { alta: r.porNivel.Alta, media: r.porNivel.Media, baja: r.porNivel.Baja },
    mitigados: riesgos.filter((x) => x.estado === "Mitigado").length,
    cerrados: riesgos.filter((x) => x.estado === "Cerrado").length,
    materializados: r.materializados,
  };
}

/** Cuando el enlace no nombra una sola prioridad. */
export interface DatosNoEncontrada {
  error: string;
  motivo: "vacia" | "no-existe" | "varias";
  opciones: { nombre: string; corto: string; vista: string; datos: string }[];
}

const SEMAFORO_SALUD = { "on-track": "verde", "in-risk": "amarillo", "off-track": "rojo" } as const;
const SEMAFORO_SPI = { good: "verde", warn: "amarillo", crit: "rojo", neutral: "sin-dato" } as const;

/** Una nota EVM (0–1) como la pinta la vista. */
export function evmPublico(indice: number | null): EvmPublico {
  const salud = healthStatusFromIndex(indice);
  const semaforo: SemaforoPublico = salud ? SEMAFORO_SALUD[salud] : "sin-dato";
  return { porcentaje: indice === null ? null : Math.round(indice * 100), semaforo, estado: TEXTO_SEMAFORO[semaforo] };
}

/** Los enlaces de una prioridad (vista y datos), con el mismo texto que usa la lista de opciones. */
function enlacesDe(p: { nombre: string; corto: string }, origen: string): { vista: string; datos: string } {
  const vista = `${origen}/prioridad/${slugPrioridad(p.corto || p.nombre)}`;
  return { vista, datos: `${vista}/datos` };
}

/** El JSON del enlace de datos. `hoy` en AAAA-MM-DD (Guatemala); `origen` = https://… de la app. */
export function datosPublicos(vista: VistaPublica, acuerdos: Acuerdo[], hoy: string, origen: string): DatosPublicos {
  const p = vista.prioridad;
  const lista: AcuerdoPublico[] = acuerdos.map((a) => ({
    id: a.id, acuerdo: a.acuerdo, responsable: a.responsable, fecha: a.fecha, estado: estadoAcuerdo(a, hoy),
    registradoPor: a.creadoNombre, registradoAt: a.creadoAt, cerradoPor: a.cerradoNombre, cerradoAt: a.cerradoAt,
  }));
  const cuantos = (e: EstadoAcuerdo) => lista.filter((a) => a.estado === e).length;
  const av = vista.avance;
  return {
    prioridad: { id: p.id, nombre: p.nombre, corto: p.corto, anio: p.anio, sponsor: vista.sponsor, pm: vista.pms },
    enlaces: enlacesDe(p, origen),
    evm: evmPublico(vista.salud),
    avance: av && {
      real: av.real, plan: av.plan, spi: av.spi === null ? null : Math.round(av.spi * 100) / 100, semaforo: SEMAFORO_SPI[spiTone(av.spi)],
    },
    proyectos: vista.ligados.map((e) => ({
      tipo: e.tipo, codigo: e.codigo, nombre: e.nombre, pm: e.pm, clase: e.clase, fase: e.fase, completo: e.completo, evm: evmPublico(e.evm),
    })),
    acuerdos: {
      resumen: {
        total: lista.length,
        abiertos: lista.filter((a) => a.estado !== "cumplido" && a.estado !== "desestimado").length,
        enRiesgo: cuantos("en riesgo"),
        vencidos: cuantos("vencido"),
        cumplidos: cuantos("cumplido"),
        desestimados: cuantos("desestimado"),
      },
      lista,
    },
    riesgos: riesgosPublicos(vista.riesgos, hoy),
    hoy,
    calculadoAt: vista.generadoAt,
  };
}

/** El JSON del enlace de datos cuando no hay una sola prioridad con ese nombre: por qué, y las posibles con sus enlaces. */
export function datosNoEncontrada(r: Extract<ResultadoVistaPublica, { tipo: "no-encontrada" }>, origen: string): DatosNoEncontrada {
  return {
    error: r.motivo === "varias" ? `«${r.texto}» coincide con varias prioridades`
      : r.motivo === "vacia" ? "Falta el nombre de la prioridad" : `No existe la prioridad «${r.texto}»`,
    motivo: r.motivo,
    opciones: r.opciones.map((o) => ({ nombre: o.nombre, corto: o.corto, ...enlacesDe(o, origen) })),
  };
}
