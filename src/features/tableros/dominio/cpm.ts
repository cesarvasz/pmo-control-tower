// Fechas CPM de los proyectos. Lógica PURA.
//
// Desde el 2026-12-21 (pedido del usuario) el CPM ya no se calcula solo desde una fecha de inicio y los «Days»: las fechas CPM se editan
// a mano y «Days» MUESTRA los días hábiles que lleva cada elemento según su CPM (dominio/calculos.ts). Lo que queda aquí: validar fechas
// y el bloqueo de las fechas CPM por plantilla.

const FECHA_ISO = /^\d{4}-\d{2}-\d{2}$/;

/** ¿Es una fecha AAAA-MM-DD real? */
export function esFechaIso(v: unknown): v is string {
  if (typeof v !== "string" || !FECHA_ISO.test(v)) return false;
  const ms = Date.parse(`${v}T00:00:00Z`);
  return Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 10) === v;
}

/**
 * Fecha de inicio DEL PROYECTO (2026-12-28, pedido del usuario): vuelve como DATO en todo tablero de proyecto, sea cual sea su plantilla o Clase
 * (también los que vinieron de Monday). Ya no mueve el CPM: solo se guarda y se muestra. null = sin fecha.
 */
export const FECHA_INICIO_MIN = "2020-01-01";
export const FECHA_INICIO_MAX = "2040-12-31";
export const fechaInicioValida = (v: unknown): v is string => esFechaIso(v) && v >= FECHA_INICIO_MIN && v <= FECHA_INICIO_MAX;

export const MENSAJE_CPM_BLOQUEADO =
  "Las fechas CPM de este proyecto están bloqueadas por su plantilla: solo un Admin puede editarlas.";

/** ¿Puede este usuario escribir las fechas CPM (rol «plan»)? Si la plantilla las bloquea, solo un Admin. */
export const puedeEditarCpm = (cpmBloqueado: boolean | undefined, esAdmin: boolean): boolean => !cpmBloqueado || esAdmin;
