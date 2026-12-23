// src/lib/actividad.ts  (cliente)
// Lo que la app está haciendo en segundo plano —cargar datos, guardar cambios, abrir otra página— para avisarle al usuario
// desde UN solo lugar: la barra de progreso de arriba y el aviso «Guardando… / ✓ Guardado / ✕ No se guardó» de la barra
// superior (components/Actividad.tsx). authedFetch (lib/api.ts) lo alimenta solo: cada GET es una carga y cada
// POST/PUT/PATCH/DELETE un guardado, así que ninguna pantalla tiene que acordarse de avisar.
//
// La parte pura (cómo cambia el estado y qué aviso toca mostrar) va separada del almacén para poder probarla sin navegador.

export type TipoActividad = "carga" | "guardado" | "navegacion";

/** Cómo terminó el último LOTE de guardados (varios guardados que se traslapan cuentan como uno). */
export interface ResultadoGuardado {
  ok: boolean;
  /** Por qué falló (el mensaje del servidor), si falló. */
  mensaje: string | null;
  at: number;
}

export interface EstadoActividad {
  carga: number;
  guardado: number;
  navegacion: number;
  /** Cuándo empezó la racha de actividad en curso (null = nada en curso). */
  desde: number | null;
  /** El primer fallo del lote de guardados en curso: se reporta cuando termina el lote. */
  falloEnLote: string | null;
  ultimoGuardado: ResultadoGuardado | null;
}

export const ESTADO_INICIAL: EstadoActividad = {
  carga: 0, guardado: 0, navegacion: 0, desde: null, falloEnLote: null, ultimoGuardado: null,
};

/** Cuánto se queda a la vista «✓ Guardado». */
export const DURACION_OK_MS = 2_500;
/** Cuánto se queda a la vista «✕ No se guardó» (más tiempo: hay que leerlo). */
export const DURACION_ERROR_MS = 8_000;
/** Una carga rápida no avisa nada: «Cargando…» solo aparece si tarda más que esto. */
export const RETARDO_CARGA_MS = 600;

const enCurso = (e: EstadoActividad) => e.carga + e.guardado + e.navegacion;

export function alEmpezar(e: EstadoActividad, tipo: TipoActividad, ahora: number): EstadoActividad {
  return { ...e, [tipo]: e[tipo] + 1, desde: e.desde ?? ahora };
}

/** `fallo` = el mensaje de error (null = terminó bien). Solo los guardados dejan resultado. */
export function alTerminar(e: EstadoActividad, tipo: TipoActividad, fallo: string | null, ahora: number): EstadoActividad {
  const n: EstadoActividad = { ...e, [tipo]: Math.max(0, e[tipo] - 1) };
  if (tipo === "guardado") {
    const falloEnLote = e.falloEnLote ?? fallo;
    if (n.guardado === 0) {
      n.ultimoGuardado = { ok: !falloEnLote, mensaje: falloEnLote, at: ahora };
      n.falloEnLote = null;
    } else {
      n.falloEnLote = falloEnLote;
    }
  }
  if (enCurso(n) === 0) n.desde = null;
  return n;
}

export type TonoAviso = "guardando" | "guardado" | "error" | "cargando";
export interface Aviso {
  tono: TonoAviso;
  texto: string;
  /** El detalle (p. ej. por qué no se guardó), para el tooltip. */
  detalle?: string;
}

/** Qué aviso toca mostrar ahora. Guardar manda sobre cargar: lo que el usuario cambió es lo que más le importa. */
export function avisoDe(e: EstadoActividad, ahora: number): Aviso | null {
  if (e.guardado > 0) return { tono: "guardando", texto: "Guardando…" };
  const g = e.ultimoGuardado;
  if (g && !g.ok && ahora - g.at < DURACION_ERROR_MS) {
    return { tono: "error", texto: "No se guardó", detalle: g.mensaje ?? undefined };
  }
  if (g && g.ok && ahora - g.at < DURACION_OK_MS) return { tono: "guardado", texto: "Guardado" };
  if (e.carga > 0 && e.desde !== null && ahora - e.desde >= RETARDO_CARGA_MS) return { tono: "cargando", texto: "Cargando…" };
  return null;
}

/** En cuántos ms puede cambiar el aviso aunque no llegue ningún evento (vence «Guardado», aparece «Cargando…»). null = nunca. */
export function proximoCambio(e: EstadoActividad, ahora: number): number | null {
  if (e.guardado > 0) return null;
  const tiempos: number[] = [];
  const g = e.ultimoGuardado;
  if (g) {
    const resta = g.at + (g.ok ? DURACION_OK_MS : DURACION_ERROR_MS) - ahora;
    if (resta > 0) tiempos.push(resta);
  }
  if (e.carga > 0 && e.desde !== null) {
    const resta = e.desde + RETARDO_CARGA_MS - ahora;
    if (resta > 0) tiempos.push(resta);
  }
  return tiempos.length ? Math.min(...tiempos) : null;
}

/** ¿Hay algo en curso? (la barra de progreso de arriba). */
export const hayActividad = (e: EstadoActividad) => enCurso(e) > 0;

export function mensajeDeError(e: unknown): string {
  return e instanceof Error && e.message ? e.message : "Error";
}

// ── Almacén (uno por pestaña del navegador) ─────────────────────────────────────
// Guarda también el aviso ya calculado: así la pantalla solo lo lee (sin relojes propios) y el almacén se encarga de
// volver a calcularlo cuando vence algo (que desaparezca «Guardado», que aparezca «Cargando…»).

let estado: EstadoActividad = ESTADO_INICIAL;
let aviso: Aviso | null = null;
let reloj: ReturnType<typeof setTimeout> | null = null;
const oyentes = new Set<() => void>();

const mismoAviso = (a: Aviso | null, b: Aviso | null) =>
  a === b || (!!a && !!b && a.tono === b.tono && a.texto === b.texto && a.detalle === b.detalle);

function avisar() {
  for (const f of oyentes) f();
}

function recalcularAviso() {
  const ahora = Date.now();
  const nuevo = avisoDe(estado, ahora);
  if (!mismoAviso(nuevo, aviso)) aviso = nuevo; // misma referencia si no cambió: no re-renderiza de gusto
  if (reloj !== null) clearTimeout(reloj);
  reloj = null;
  const espera = proximoCambio(estado, ahora);
  if (espera !== null) {
    reloj = setTimeout(() => {
      reloj = null;
      recalcularAviso();
      avisar();
    }, espera + 20);
  }
}

function emitir(nuevo: EstadoActividad) {
  estado = nuevo;
  recalcularAviso();
  avisar();
}

export function suscribirActividad(f: () => void): () => void {
  oyentes.add(f);
  return () => { oyentes.delete(f); };
}

export const leerActividad = (): EstadoActividad => estado;
/** El aviso que toca mostrar ahora (lo recalcula el almacén; null = nada que decir). */
export const leerAviso = (): Aviso | null => aviso;

// Para los avisos en vivo (lib/enVivo.ts): una pantalla no se recarga en medio de un guardado de esta pestaña, y descarta
// lo que leyó si empezó uno mientras leía (lo leído podría no traer ese cambio y lo borraría de la pantalla).
let guardadosIniciados = 0;

/** Cuántos guardados han empezado en esta pestaña desde que se abrió. */
export const leerGuardadosIniciados = (): number => guardadosIniciados;

/** Llama `f` una vez, cuando no quede ningún guardado en curso (si ya no hay, enseguida pero no en la misma llamada).
 *  Devuelve con qué cancelarlo. */
export function alTerminarGuardados(f: () => void): () => void {
  let hecho = false;
  const revisar = () => {
    if (hecho || estado.guardado > 0) return;
    hecho = true;
    quitar();
    f();
  };
  const quitar = suscribirActividad(revisar);
  if (estado.guardado === 0) queueMicrotask(revisar);
  return () => { hecho = true; quitar(); };
}

/** Marca que empezó algo. Devuelve con qué terminarlo (una sola vez): sin argumento = bien; con un mensaje = falló. */
export function empezarActividad(tipo: TipoActividad): (fallo?: string | null) => void {
  if (tipo === "guardado") guardadosIniciados += 1;
  emitir(alEmpezar(estado, tipo, Date.now()));
  let terminada = false;
  return (fallo = null) => {
    if (terminada) return;
    terminada = true;
    emitir(alTerminar(estado, tipo, fallo, Date.now()));
  };
}

/** Corre `trabajo` avisando que está en curso (p. ej. guardar + volver a leer el tablero cuenta como UN guardado). */
export async function conActividad<T>(tipo: TipoActividad, trabajo: () => Promise<T>): Promise<T> {
  const terminar = empezarActividad(tipo);
  try {
    const r = await trabajo();
    terminar();
    return r;
  } catch (e) {
    terminar(mensajeDeError(e));
    throw e;
  }
}
