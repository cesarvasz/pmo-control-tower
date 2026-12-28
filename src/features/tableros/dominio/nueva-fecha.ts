// New Limit Date con aprobación del Sponsor (pedido 2026-12-11). Lógica PURA.
//
// En un proyecto que vive en la app (categoría «proyecto», no sincronizado con Monday) la «New Limit Date» (rol nueva_fecha_limite) ya no se
// escribe directo en la celda: se SOLICITA con
//   · la fecha nueva,
//   · la razón del cambio,
//   · el responsable del atraso: un ROL (PM, CKU o Sponsor; 2026-12-11, antes era una persona del Directorio). El PM elige el rol y la pantalla muestra
//     de una vez quién lo tiene en ese proyecto («CKU · Ana López»). Que la aprueba el Sponsor incluye al responsable elegido.
//     «Desarrollador» (2026-12-17): otro desarrollo afectó a este; no es una persona del proyecto, así que se pide un texto con QUÉ desarrollo
//     lo afectó (obligatorio). Su atraso no le cuenta a nadie (decisión del usuario, igual que Sponsor).
// y queda PENDIENTE: no cuenta en métricas ni costo hasta que el Sponsor del proyecto la aprueba (por Google Chat o en la app). Si la rechaza
// (con motivo), se descarta y el PM puede pedir otra. Un Admin puede aprobar o rechazar en lugar del Sponsor; sin Sponsor, la solicitud va a
// los Admins. Pedir otra fecha mientras hay una pendiente cancela la anterior. Decisiones del usuario: docs/tableros/diseno.md.

import type { Columna, Tablero } from "./tablero";
import { esFechaIso } from "./cpm";

export type EstadoSolicitud = "pendiente" | "aprobada" | "rechazada" | "cancelada";

/**
 * Los roles que pueden ser el responsable de un atraso (decisiones del usuario): el PM, el CKU y el Sponsor del proyecto (2026-12-11) y
 * «Desarrollador» (2026-12-17: otro desarrollo afectó a este; pide el texto de cuál).
 */
export const ROLES_ATRASO = [
  { clave: "pm", etiqueta: "PM" },
  { clave: "cku", etiqueta: "CKU" },
  { clave: "sponsor", etiqueta: "Sponsor" },
  { clave: "desarrollador", etiqueta: "Desarrollador" },
] as const;
export type RolAtraso = (typeof ROLES_ATRASO)[number]["clave"];
export const esRolAtraso = (v: unknown): v is RolAtraso => ROLES_ATRASO.some((r) => r.clave === v);
export const etiquetaRolAtraso = (rol: RolAtraso): string => ROLES_ATRASO.find((r) => r.clave === rol)!.etiqueta;

/** Los roles que tiene una persona del proyecto (PM, CKU, Sponsor). «Desarrollador» no: en su lugar se escribe qué desarrollo afectó. */
export type RolAtrasoConPersona = Exclude<RolAtraso, "desarrollador">;
export const tienePersona = (rol: RolAtraso): rol is RolAtrasoConPersona => rol !== "desarrollador";
/** ¿Este rol pide el texto de qué otro desarrollo afectó? */
export const pideDetalle = (rol: RolAtraso | null | undefined): rol is "desarrollador" => rol === "desarrollador";
/** Quién tiene cada rol en un proyecto (nombres del Directorio; un rol sin persona queda como lista vacía). */
export type NombresPorRolAtraso = Record<RolAtrasoConPersona, string[]>;
export const SIN_NOMBRES_ROL: NombresPorRolAtraso = { pm: [], cku: [], sponsor: [] };

export const MIN_DETALLE = 5;
export const MAX_DETALLE = 300;
export const ETIQUETA_DETALLE = "¿Qué otro desarrollo afectó a este?";
export const MENSAJE_DETALLE = `Indica qué otro desarrollo afectó a este (mínimo ${MIN_DETALLE} caracteres)`;

/**
 * «CKU · Ana López» (o «CKU · Ana López y Luis Pérez»); sin persona, solo el rol. «Desarrollador · Lo afectó: PM-031 Integración SAP».
 * Las solicitudes de antes (sin rol) muestran el nombre que se eligió.
 */
export function textoResponsableAtraso(rol: RolAtraso | null, nombres: string, detalle?: string | null): string {
  if (!rol) return nombres;
  if (rol === "desarrollador") return detalle ? `${etiquetaRolAtraso(rol)} · Lo afectó: ${detalle}` : etiquetaRolAtraso(rol);
  return nombres ? `${etiquetaRolAtraso(rol)} · ${nombres}` : etiquetaRolAtraso(rol);
}

/** El texto de una opción del selector de responsable: el rol con quién lo tiene («CKU · Ana López», «Sponsor (sin persona asignada)»). */
export function opcionResponsableAtraso(rol: RolAtraso, nombres: NombresPorRolAtraso): string {
  if (!tienePersona(rol)) return `${etiquetaRolAtraso(rol)} (otro desarrollo afectó a este)`;
  const lista = nombres[rol];
  return textoResponsableAtraso(rol, nombresDe(lista.map((nombre) => ({ nombre })))) + (lista.length ? "" : " (sin persona asignada)");
}

/** El texto de qué desarrollo afectó: limpio y en una línea; null si no alcanza o es muy largo. */
export function leerDetalle(v: unknown): string | null {
  const d = limpio(v).replace(/\s*\n\s*/g, " ");
  return d.length >= MIN_DETALLE && d.length <= MAX_DETALLE ? d : null;
}

/** Quien puede aprobar: un Sponsor del proyecto (o un Admin, si el proyecto no tiene Sponsor). */
export interface Aprobador { email: string; nombre: string }

export interface SolicitudFecha {
  id: string;
  tableroId: string;
  elementoId: string;
  columnaId: string;
  /** La New Limit Date pedida (AAAA-MM-DD). */
  fecha: string;
  /** La que tenía la celda al pedirla. */
  fechaAnterior: string | null;
  razon: string;
  /** El rol responsable del atraso; null en las solicitudes de antes (se elegía una persona). */
  responsableRol: RolAtraso | null;
  responsableId: string | null;
  /** Quién tenía ese rol cuando se pidió (nombres), o la persona elegida en las solicitudes de antes. */
  responsableNombre: string;
  /** Con «Desarrollador»: qué otro desarrollo afectó a este. null en los demás roles. */
  responsableDetalle: string | null;
  solicitadoPorEmail: string;
  solicitadoPorNombre: string;
  aprobadores: Aprobador[];
  /** El proyecto no tenía Sponsor: la solicitud fue a los Admins. */
  sinSponsor: boolean;
  estado: EstadoSolicitud;
  motivoRechazo: string | null;
  /** Comentario OPCIONAL de quien la aprobó (2026-12-28). null = sin comentario. */
  comentario: string | null;
  resueltoPorEmail: string | null;
  resueltoPorNombre: string | null;
  resueltoVia: "chat" | "app" | null;
  resueltoAt: string | null;
  creadoAt: string;
  /** Correos de los aprobadores a los que les llegó por Google Chat. */
  avisadosPorChat: string[];
}

export const MIN_RAZON = 15;
export const MAX_RAZON = 1000;
export const MIN_MOTIVO_RECHAZO = 5;
export const MAX_MOTIVO_RECHAZO = 1000;
const FECHA_MIN = "2020-01-01";
const FECHA_MAX = "2040-12-31";

export const MENSAJE_NUEVA_FECHA_CON_APROBACION =
  "La New Limit Date necesita la aprobación del Sponsor: haz clic en la celda y usa «Solicitar nueva fecha».";

export const TEXTO_ESTADO: Record<EstadoSolicitud, string> = {
  pendiente: "Pendiente de aprobación",
  aprobada: "Aprobada",
  rechazada: "Rechazada",
  cancelada: "Cancelada",
};

/** ¿Esta celda es una New Limit Date que pide aprobación? Solo en tableros de proyecto. */
export function nuevaFechaConAprobacion(t: Pick<Tablero, "categoria">, c: Pick<Columna, "rol">): boolean {
  return t.categoria === "proyecto" && c.rol === "nueva_fecha_limite";
}

/** Lo que llena el PM al pedir la fecha. */
export interface DatosSolicitud { fecha: string; razon: string; responsableRol: RolAtraso; responsableDetalle: string | null }

/** Texto limpio: sin espacios a los lados ni líneas en blanco de más. */
const limpio = (v: unknown): string => (typeof v === "string" ? v.replace(/\r\n?/g, "\n").replace(/\n{3,}/g, "\n\n").trim() : "");

/** Lee y valida lo que mandó el PM. `actual` = la New Limit Date vigente (no se pide la misma). */
export function leerSolicitud(d: Record<string, unknown>, actual: unknown): { datos: DatosSolicitud | null; errores: string[] } {
  const errores: string[] = [];
  const fecha = typeof d.fecha === "string" ? d.fecha.trim() : "";
  if (!esFechaIso(fecha) || fecha < FECHA_MIN || fecha > FECHA_MAX) errores.push("Elige la nueva fecha");
  else if (fecha === actual) errores.push("Esa ya es la New Limit Date vigente");
  const razon = limpio(d.razon);
  if (razon.length < MIN_RAZON) errores.push(`Explica la razón del cambio (mínimo ${MIN_RAZON} caracteres)`);
  else if (razon.length > MAX_RAZON) errores.push(`La razón es muy larga (máximo ${MAX_RAZON} caracteres)`);
  const responsableRol = typeof d.responsableRol === "string" ? d.responsableRol.trim() : "";
  if (!esRolAtraso(responsableRol)) errores.push("Elige el responsable del atraso (PM, CKU, Sponsor o Desarrollador)");
  // El texto de qué desarrollo afectó solo se guarda con «Desarrollador» (con los demás roles se ignora).
  const responsableDetalle = responsableRol === "desarrollador" ? leerDetalle(d.responsableDetalle) : null;
  if (responsableRol === "desarrollador" && !responsableDetalle) errores.push(MENSAJE_DETALLE);
  return errores.length || !esRolAtraso(responsableRol) ? { datos: null, errores } : { datos: { fecha, razon, responsableRol, responsableDetalle }, errores };
}

/** El motivo del rechazo, limpio; null si no alcanza. */
export function leerMotivoRechazo(v: unknown): string | null {
  const m = limpio(v);
  return m.length >= MIN_MOTIVO_RECHAZO && m.length <= MAX_MOTIVO_RECHAZO ? m : null;
}

export const MAX_COMENTARIO = 1000;

/** El comentario opcional al aprobar: vacío → null; más largo que MAX_COMENTARIO → se recorta (no se pierde la aprobación por eso). */
export function leerComentario(v: unknown): string | null {
  const c = limpio(v);
  if (!c) return null;
  return c.length <= MAX_COMENTARIO ? c : `${c.slice(0, MAX_COMENTARIO - 1).trimEnd()}…`;
}

export const MENSAJE_MOTIVO_RECHAZO = `Escribe el motivo del rechazo (mínimo ${MIN_MOTIVO_RECHAZO} caracteres): el PM lo recibe.`;

/** ¿Esta persona puede aprobar o rechazar? Un aprobador de la solicitud (por correo) o un Admin de la app; solo mientras está pendiente. */
export function puedeResolver(s: Pick<SolicitudFecha, "aprobadores" | "estado">, email: string, esAdmin: boolean): boolean {
  if (s.estado !== "pendiente") return false;
  const yo = email.trim().toLowerCase();
  return esAdmin || s.aprobadores.some((a) => a.email === yo);
}

/** La lista de aprobadores de un JSON guardado (correos en minúsculas, sin repetidos). */
export function aprobadoresDe(v: unknown): Aprobador[] {
  if (!Array.isArray(v)) return [];
  const vistos = new Set<string>();
  const out: Aprobador[] = [];
  for (const x of v) {
    if (!x || typeof x !== "object") continue;
    const email = typeof (x as Aprobador).email === "string" ? (x as Aprobador).email.trim().toLowerCase() : "";
    if (!email || vistos.has(email)) continue;
    vistos.add(email);
    const nombre = typeof (x as Aprobador).nombre === "string" && (x as Aprobador).nombre.trim() ? (x as Aprobador).nombre.trim() : email;
    out.push({ email, nombre });
  }
  return out;
}

/** «Ana López y Luis Pérez» / «Ana, Luis y Marta». */
export function nombresDe(aprobadores: Pick<Aprobador, "nombre">[]): string {
  const n = aprobadores.map((a) => a.nombre);
  return n.length <= 1 ? (n[0] ?? "") : `${n.slice(0, -1).join(", ")} y ${n.at(-1)}`;
}

/**
 * Cómo se encuentra la iniciativa de un proyecto para saber su Sponsor (las mismas reglas que el dashboard, `projEnrichBoards` en lib/proj.ts):
 *  · nació en la app → su Ini ID (`desdeIniciativa`);
 *  · vino de Monday → la iniciativa cuyo «Project ID» es el código del tablero (PM-013 no tiene una propia: comparte la de PM-003);
 *  · DUCAfast SV → su Sponsor siempre es Javier Claros (excepción del dashboard), sin mirar la iniciativa.
 */
export type BusquedaSponsor =
  | { por: "iniId"; valor: string }
  | { por: "projectId"; valor: string }
  | { por: "persona"; nombre: string }
  | null;

export const SPONSOR_DUCAFAST_SV = "Javier Claros";

export function busquedaDeSponsor(t: { nombre?: string | null; codigo?: string | null; desdeIniciativa?: string | null }): BusquedaSponsor {
  const iniId = (t.desdeIniciativa ?? "").trim();
  if (iniId) return { por: "iniId", valor: iniId };
  const nombre = (t.nombre ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ");
  if (nombre.includes("ducafast sv")) return { por: "persona", nombre: SPONSOR_DUCAFAST_SV };
  const codigo = (t.codigo ?? "").trim().toUpperCase();
  if (!codigo) return null;
  return { por: "projectId", valor: codigo === "PM-013" ? "PM-003" : codigo };
}

/**
 * Los ids (Directorio) de los Sponsors de una iniciativa. En el tablero de Iniciativas, «Sponsor» es un ESPEJO de la relación «Estrategia»:
 * la persona de la columna Sponsor (`campo`) del elemento de Estrategia ligado. Si el espejo no viene de una relación, no hay Sponsor que leer.
 */
export function sponsorIdsDeIniciativa(o: {
  espejo: { columna: string; campo: string };
  columnasIni: Pick<Columna, "id" | "tipo">[];
  valoresIni: Record<string, unknown>;
  ligados: { id: string; valores: Record<string, unknown> }[];
}): string[] {
  const origen = o.columnasIni.find((c) => c.id === o.espejo.columna);
  if (!origen || origen.tipo !== "relacion" || !o.espejo.campo) return [];
  const ids = Array.isArray(o.valoresIni[origen.id]) ? (o.valoresIni[origen.id] as unknown[]).filter((x): x is string => typeof x === "string") : [];
  const out = new Set<string>();
  for (const id of ids) {
    const v = o.ligados.find((l) => l.id === id)?.valores[o.espejo.campo];
    if (Array.isArray(v)) for (const p of v) if (typeof p === "string" && p) out.add(p);
  }
  return [...out];
}

/** Las solicitudes de UNA celda: la pendiente (si hay), la última y todas (de la más nueva a la más vieja). */
export function solicitudesDeCelda<T extends Pick<SolicitudFecha, "elementoId" | "columnaId" | "estado" | "creadoAt">>(
  lista: T[], elementoId: string, columnaId: string,
): { pendiente: T | null; ultima: T | null; historial: T[] } {
  const historial = lista.filter((s) => s.elementoId === elementoId && s.columnaId === columnaId).sort((a, b) => b.creadoAt.localeCompare(a.creadoAt));
  return { pendiente: historial.find((s) => s.estado === "pendiente") ?? null, ultima: historial[0] ?? null, historial };
}

/** La marca de la celda: «pendiente» mientras espera; «rechazada» si lo último que se pidió fue rechazado (hasta que se pida otra). */
export function marcaDeCelda(lista: Pick<SolicitudFecha, "elementoId" | "columnaId" | "estado" | "creadoAt">[], elementoId: string, columnaId: string): "pendiente" | "rechazada" | null {
  const { pendiente, ultima } = solicitudesDeCelda(lista, elementoId, columnaId);
  if (pendiente) return "pendiente";
  return ultima?.estado === "rechazada" ? "rechazada" : null;
}
