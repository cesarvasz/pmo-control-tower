// Acuerdos de Prioridades GG (2026-12-29): lo que se acuerda en la reunión de los lunes con Gerencia General para cada
// prioridad (bloque «Acuerdos» de /prioridades). Reglas PURAS, las mismas del HTML de la PMO (Tablero_Prioridades_GG_2027):
//  · Se registra con el acuerdo, su responsable (una persona del directorio o «Gerencia General») y su fecha.
//  · Estado automático con la fecha: «en curso»; «en riesgo» si faltan 2 días o menos; «vencido» si ya pasó.
//  · Manual: «cumplido» o «desestimado». Detienen el cálculo y ya no se revierten.
//  · Vencido → aviso en la campanita a su responsable (2026-12-29). Gerencia General no es una persona: sus acuerdos no avisan.
//  · Con un proyecto ligado elegido (2026-12-30) también es un item «Acuerdo» de su tablero, y el cierre va en los dos sentidos:
//    dominio/acuerdo-en-tablero.ts.
// La tabla, en supabase/migrations/20261229180000_prioridad_acuerdos.sql; leer y guardar, en datos/acuerdos.ts.

import { esUuid, textoLargo } from "./minutas";
import { fechaValida } from "./tipos-columna/tipo";

/** Lo que se guarda: «en curso» al crearse, o el cierre que alguien marcó. */
export const ESTADOS_ACUERDO = ["en curso", "cumplido", "desestimado"] as const;
export type EstadoGuardado = (typeof ESTADOS_ACUERDO)[number];
/** Los cierres que se marcan a mano (no se revierten). */
export const CIERRES_ACUERDO = ["cumplido", "desestimado"] as const;
export type CierreAcuerdo = (typeof CIERRES_ACUERDO)[number];
/** Lo que se muestra: el guardado, o el calculado con la fecha mientras sigue abierto. */
export type EstadoAcuerdo = "en curso" | "en riesgo" | "vencido" | CierreAcuerdo;

/** Responsable que no es una persona del directorio (como en la lista del HTML). */
export const GERENCIA_GENERAL = "Gerencia General";
/** El valor que manda la ventana cuando el responsable es Gerencia General. */
export const RESPONSABLE_GG = "gg";
export const LIMITE_ACUERDO = 500;
/** Faltan estos días o menos → «en riesgo» (días de calendario, como el HTML). */
export const DIAS_EN_RIESGO = 2;

export interface Acuerdo {
  id: string;
  acuerdo: string;
  /** El nombre a mostrar: el de la persona del directorio, o el guardado (Gerencia General, o alguien que ya no está). */
  responsable: string;
  responsablePersonaId: string | null;
  /** AAAA-MM-DD */
  fecha: string;
  estado: EstadoGuardado;
  creadoNombre: string;
  creadoAt: string;
  cerradoNombre: string | null;
  cerradoAt: string | null;
}

/** Quién puede quedar de responsable: las personas activas del directorio (Gerencia General la agrega la pantalla). */
export interface ResponsableAcuerdo { id: string; nombre: string }

/** Lo que trae GET /api/prioridades/acuerdos. */
export interface AcuerdosPrioridad {
  acuerdos: Acuerdo[];
  responsables: ResponsableAcuerdo[];
  /** Tiene la acción edit_acuerdos_gg: registra y cierra. */
  puedeEditar: boolean;
}

export const acuerdoCerrado = (estado: EstadoGuardado): estado is CierreAcuerdo => estado !== "en curso";

const diaUtc = (iso: string) => Date.UTC(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10)));

/** El estado a mostrar. `hoy` en AAAA-MM-DD (hora de Guatemala). */
export function estadoAcuerdo(a: Pick<Acuerdo, "estado" | "fecha">, hoy: string): EstadoAcuerdo {
  if (acuerdoCerrado(a.estado)) return a.estado;
  const dias = Math.round((diaUtc(a.fecha) - diaUtc(hoy)) / 86_400_000);
  return dias < 0 ? "vencido" : dias <= DIAS_EN_RIESGO ? "en riesgo" : "en curso";
}

/** Los abiertos primero (los que vencen antes arriba), después los cerrados; a igual fecha, el más viejo primero. */
export function ordenarAcuerdos<T extends Pick<Acuerdo, "estado" | "fecha" | "creadoAt">>(lista: T[]): T[] {
  return [...lista].sort((a, b) =>
    Number(acuerdoCerrado(a.estado)) - Number(acuerdoCerrado(b.estado))
    || a.fecha.localeCompare(b.fecha)
    || a.creadoAt.localeCompare(b.creadoAt));
}

export function contarAcuerdos(lista: Pick<Acuerdo, "estado">[]): { abiertos: number; cerrados: number } {
  const cerrados = lista.filter((a) => acuerdoCerrado(a.estado)).length;
  return { abiertos: lista.length - cerrados, cerrados };
}

export interface DatosAcuerdo {
  acuerdo: string;
  /** RESPONSABLE_GG o el id de una persona del directorio. */
  responsable: string;
  fecha: string;
  /** Solo del formulario (2026-12-30): el código del proyecto ligado a cuyo tablero también se agrega como item «Acuerdo». Sin él,
   *  queda solo en Prioridades. Lo revisa datos/acuerdos-tablero.ts (no validarAcuerdo). */
  proyecto?: string;
}

/** Valida y limpia lo que llega del formulario. Devuelve los datos o el primer error, en palabras para la persona. */
export function validarAcuerdo(d: Record<string, unknown>): { ok: true; datos: DatosAcuerdo } | { ok: false; error: string } {
  const acuerdo = textoLargo(d.acuerdo, LIMITE_ACUERDO);
  if (!acuerdo) return { ok: false, error: "Escribe el acuerdo." };
  const responsable = d.responsable === RESPONSABLE_GG || esUuid(d.responsable) ? (d.responsable as string) : null;
  if (!responsable) return { ok: false, error: "Elige el responsable." };
  const fecha = fechaValida(d.fecha);
  if (!fecha) return { ok: false, error: "Pon la fecha del acuerdo." };
  return { ok: true, datos: { acuerdo, responsable, fecha } };
}

/** Un acuerdo vencido de la persona, para la campanita (GET /api/prioridades/acuerdos/alertas). */
export interface AlertaAcuerdo {
  id: string;
  /** La prioridad (elemento del tablero Estrategia) y su nombre, para abrirla en /prioridades. */
  prioridadId: string;
  prioridad: string;
  acuerdo: string;
  /** AAAA-MM-DD */
  fecha: string;
  /** Puede abrir esa prioridad en /prioridades (es su Sponsor o ve todas). Si no, el aviso no lleva enlace. */
  puedeAbrir: boolean;
}

/** Lo avisa la pantalla que guardó un acuerdo, para que la campanita de la MISMA ventana se actualice (los avisos en vivo de la
 *  base no recargan la pestaña que hizo el cambio). */
export const EVENTO_ACUERDOS_CAMBIARON = "pmo:acuerdos-cambiaron";

/** /prioridades abierta en una prioridad (la pestaña y su año). */
export const enlacePrioridad = (prioridadId: string) => `/prioridades?prioridad=${encodeURIComponent(prioridadId)}`;

export const esCierreAcuerdo = (v: unknown): v is CierreAcuerdo => (CIERRES_ACUERDO as readonly unknown[]).includes(v);
