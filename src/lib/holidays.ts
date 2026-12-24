// src/lib/holidays.ts
// Asuetos oficiales de Guatemala — fuente única para el modal (AsuetosModal)
// y para los cálculos de días hábiles, que deben excluir estos días.

export interface Asueto {
  date: string;   // ISO yyyy-mm-dd
  name: string;
  note?: string;  // p. ej. "Medio día" o "Semana Santa"
  /** Asueto solo desde el mediodía (24 y 31 de diciembre): la mañana se trabaja, así que CUENTA como día hábil (2026-12-24, pedido del
   *  usuario). Se sigue mostrando en la lista de asuetos y en el calendario, y al agendar solo se ofrecen horarios de la mañana. */
  medioDia?: true;
}

// Asuetos 2026 (Art. 127 del Código de Trabajo + Día de la Madre + fiesta
// patronal de la Ciudad de Guatemala). Semana Santa: Pascua 2026 = 5 abr.
// El Día del Ejército se trasladó del 30 al 29 de junio en 2026.
export const ASUETOS_2026: Asueto[] = [
  { date: "2026-01-01", name: "Año Nuevo" },
  { date: "2026-04-02", name: "Jueves Santo", note: "Semana Santa" },
  { date: "2026-04-03", name: "Viernes Santo", note: "Semana Santa" },
  { date: "2026-04-04", name: "Sábado Santo", note: "Semana Santa" },
  { date: "2026-05-01", name: "Día del Trabajo" },
  { date: "2026-05-10", name: "Día de la Madre" },
  { date: "2026-06-29", name: "Día del Ejército", note: "Trasladado del 30 jun" },
  { date: "2026-08-15", name: "Día de la Asunción", note: "Fiesta patronal · Ciudad de Guatemala" },
  { date: "2026-09-15", name: "Día de la Independencia" },
  { date: "2026-10-20", name: "Día de la Revolución" },
  { date: "2026-11-01", name: "Día de Todos los Santos" },
  { date: "2026-12-24", name: "Nochebuena", note: "A partir del mediodía", medioDia: true },
  { date: "2026-12-25", name: "Navidad" },
  { date: "2026-12-31", name: "Fin de Año", note: "A partir del mediodía", medioDia: true },
];

// Asuetos 2027. Pascua 2027 = 28 mar. Cálculo por regla (Decreto 19-2018): el Día
// del Ejército (miércoles 30 jun) pasa al lunes anterior, 28 jun; Año Nuevo, Semana
// Santa, 15 sep, 1 nov y 24/25/31 dic no se trasladan; 1 may y 20 oct tampoco. Aún no
// hay anuncio oficial del Ministerio de Trabajo: confirmar cuando se publique.
export const ASUETOS_2027: Asueto[] = [
  { date: "2027-01-01", name: "Año Nuevo" },
  { date: "2027-03-25", name: "Jueves Santo", note: "Semana Santa" },
  { date: "2027-03-26", name: "Viernes Santo", note: "Semana Santa" },
  { date: "2027-03-27", name: "Sábado Santo", note: "Semana Santa" },
  { date: "2027-05-01", name: "Día del Trabajo" },
  { date: "2027-05-10", name: "Día de la Madre" },
  { date: "2027-06-28", name: "Día del Ejército", note: "Trasladado del 30 jun" },
  { date: "2027-08-15", name: "Día de la Asunción", note: "Fiesta patronal · Ciudad de Guatemala" },
  { date: "2027-09-15", name: "Día de la Independencia" },
  { date: "2027-10-20", name: "Día de la Revolución" },
  { date: "2027-11-01", name: "Día de Todos los Santos" },
  { date: "2027-12-24", name: "Nochebuena", note: "A partir del mediodía", medioDia: true },
  { date: "2027-12-25", name: "Navidad" },
  { date: "2027-12-31", name: "Fin de Año", note: "A partir del mediodía", medioDia: true },
];

/** Todos los asuetos cargados, por año. */
export const ASUETOS_POR_ANIO: { anio: number; asuetos: Asueto[] }[] = [
  { anio: 2026, asuetos: ASUETOS_2026 },
  { anio: 2027, asuetos: ASUETOS_2027 },
];

const TODOS = ASUETOS_POR_ANIO.flatMap((g) => g.asuetos);

/** Conjunto de fechas (yyyy-mm-dd) a excluir en cálculos de días hábiles: solo los asuetos de día completo (los de medio día sí cuentan). */
export const HOLIDAY_SET: Set<string> = new Set(TODOS.filter((a) => !a.medioDia).map((a) => a.date));

/** Los asuetos de medio día (yyyy-mm-dd): hábiles, pero solo por la mañana. */
export const MEDIO_DIA_SET: Set<string> = new Set(TODOS.filter((a) => a.medioDia).map((a) => a.date));

/** ¿La fecha (en hora local) es un asueto oficial de día completo? (24 y 31 de diciembre no: son de medio día y se trabajan.) */
export function isHoliday(d: Date): boolean {
  const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  return HOLIDAY_SET.has(iso);
}
