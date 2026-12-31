// src/types/index.ts
// Tipos compartidos entre la API route (datos crudos) y el cliente (datos procesados).

// ── Datos CRUDOS que devuelve Monday / la API route ────────────────────
export interface BoardColumnValue {
  id: string;
  text: string | null;
  column?: { title: string; settings_str?: string } | null; // settings_str: labels de columnas Status (JSON)
  display_value?: string | null; // valor de columnas mirror / board_relation
}

export interface BoardSubitem {
  id: string;
  name: string;
  email?: string | null; // email único del item para actualizar su bitácora por correo
  column_values: BoardColumnValue[];
  board?: { id: string } | null; // board OCULTO de subitems — lo necesita la mutación de status (distinto del board del item padre)
}

export interface BoardItem {
  id: string;
  name: string;
  email?: string | null; // email único del item para actualizar su bitácora por correo
  group: { title: string };
  column_values: BoardColumnValue[];
  subitems?: BoardSubitem[];
}

export interface ProjBoardRaw {
  id: string;
  name: string;
  items_page: { items: BoardItem[] };
}

export interface CalMeetingRaw {
  codigo: string;
  meeting: string; // "M1" | "M2"
  inicio: string;
  fin: string;
}

/** Fila cruda de la hoja de Google (encabezados dinámicos → claves). */
export type SheetRow = Record<string, string | number>;

/** Fila de la hoja "ROI" (Google Sheets, pestaña "003") — un expediente C807 por
 *  fila, en formato ANCHO: cada hito del trámite es una columna con su fecha.
 *  Fuente independiente del resto del dashboard (ver apps-script/roi-log.gs).
 *  Claves = nombres exactos de columna en la hoja.
 *
 *  Nota: un mismo c807_file puede repetirse en varias filas cuando alguna
 *  dimensión difiere (hoy solo `Proceso`: Aduana / Importación). */
export interface RoiRow {
  c807_file: string;
  Proceso: string;
  Cliente: string;
  Usuario: string;
  Analista: string;
  Embarque: string;
  Documento: string;
  Mesa: string;
  Docalpha: string;
  /** Importación / Exportación — columna nueva de la hoja 003, usada como filtro. */
  Impexp: string;
  // Hitos (fechas). Vacío = el expediente no alcanzó ese hito.
  Creado: string;
  DPR: string;
  Clasificacion_exacta: string;
  Creacion_Pre_DUCA: string;
  Revision_Analista: string;
  Solicitar_firma_def: string;
  /** Solicitud del file (fecha, columna nueva). Inicio del T0 = Solicitud → Creado,
   *  que se mide aparte de la cadena T1–T5 (lib/tramites.ts). Opcional: la hoja
   *  vieja no la trae. */
  Solicitud?: string;
  // Digitalización. Vienen como número en la hoja; el decodificador los pasa a
  // texto y lib/tramites.ts los convierte de vuelta.
  "Documents Count": string;
  "Pages Count": string;
  Licencias: string;
  Costo: string;
}

/**
 * Hoja ROI tal como la manda el Apps Script: codificada, no en filas crudas.
 * Los textos que se repiten van por diccionario y las fechas como segundos desde
 * `epoca` — 27.6 MB pasan a 5.0 MB. `src/lib/roi.ts` la decodifica a `RoiRow[]`.
 *
 * Cada fila es posicional: primero las columnas `libres` (texto tal cual), luego
 * un índice de `dicc` por cada columna de `textos`, luego los segundos de cada
 * columna de `fechas` (null si el hito no ocurrió).
 */
export interface RoiPayload {
  epoca: number;
  /** ISO de cuándo el Apps Script armó el caché. Ausente si lo generó al vuelo. */
  generado?: string;
  libres: string[];
  textos: string[];
  fechas: string[];
  dicc: Record<string, string[]>;
  filas: (string | number | null)[][];
}

/** Fila del archivo "Clonacion files" (Google Sheets, pestaña "clonacion") —
 *  un archivo DISTINTO al de la hoja ROI de 003. Una clonación de file por
 *  fila. Fuente independiente de 003 (ver apps-script/roi-clonacion.gs).
 *  Claves = nombres exactos de columna en la hoja.
 *
 *  Nota: un mismo c807_file puede repetirse (varias clonaciones del mismo
 *  file) — no se deduplica. */
export interface ClonacionRow {
  c807_file: string;
  /** Fecha suelta del origen — se codifica igual, pero la app no la usa. */
  Fecha: string;
  Solicitud_fecha: string;
  Creacion_fecha: string;
  Usuario: string;
  Cliente: string;
  Mesa: string;
  Proceso: string;
  /** Texto libre del origen. Llega con HTML ("a<br>b") — ver limpiarComentario. */
  Comentario: string;
}

/** Hoja "Clonación" tal como la manda el Apps Script: codificada, mismo
 *  esquema que RoiPayload (ver apps-script/roi-clonacion.gs). */
export interface ClonacionPayload {
  epoca: number;
  generado?: string;
  libres: string[];
  textos: string[];
  fechas: string[];
  dicc: Record<string, string[]>;
  filas: (string | number | null)[][];
}

/** Fila del archivo "Clonacion files" (Google Sheets, pestaña "implementacion")
 *  — el mismo archivo que Clonación, otra pestaña. Fuente independiente (ver
 *  apps-script/roi-implementacion.gs). Claves = nombres exactos de columna en la
 *  hoja. Los importes llegan ya como número; null = celda vacía. */
export interface ImplementacionRow {
  File: string;
  /** Fecha de facturación: "yyyy-MM-ddTHH:mm:ss" (hora de pared), "" si la hoja no trae fecha.
   *  En la hoja la columna se llamó «Fecha_cierre» y ahora es «fecha_facturacion». */
  fecha_facturacion: string;
  Cliente: string;
  Usuario: string;
  ingresos_facturados: number | null;
  egresos_liquidados: number | null;
  /** Profit en dólares, tal como viene en la hoja. */
  Profit: number | null;
  Proceso?: string;
  /** Servicio facturado. */
  Servicio?: string;
  Monto?: number | null;
  TC?: number | null;
  Factura?: number | null;
}

/** Hoja "implementacion" tal como la manda el Apps Script: codificada, mismo
 *  esquema que RoiPayload (ver apps-script/roi-implementacion.gs). */
export interface ImplementacionPayload {
  epoca: number;
  generado?: string;
  libres: string[];
  textos: string[];
  fechas: string[];
  dicc: Record<string, string[]>;
  filas: (string | number | null)[][];
}

/** Fila de la hoja ROI, pestaña "008" (Ducafast SV · análisis de tiempos), tal
 *  como la entrega /api/roi/008. Fuente independiente de 003 (ver
 *  apps-script/roi-008.gs). Claves = nombres de columna TAL COMO vienen en la
 *  hoja — la app las busca por nombre normalizado (lib/tiempos008.ts), así que
 *  no se tipan columna por columna. Las fechas llegan como "yyyy-MM-ddTHH:mm:ss"
 *  (hora de pared) o "" si la celda está vacía; el resto, como texto o número. */
export type Roi008Row = Record<string, string | number | null>;

/** Pestaña "008" tal como la manda el Apps Script: codificada, mismo esquema que RoiPayload. */
export interface Roi008Payload {
  epoca: number;
  generado?: string;
  libres: string[];
  textos: string[];
  fechas: string[];
  dicc: Record<string, string[]>;
  filas: (string | number | null)[][];
  /** Motivo por el que el script no encontró datos (pestaña o ID ausentes). */
  aviso?: string;
}

/** Meta de un cliente en Implementación (la captura el usuario a mano). Es la misma
 *  para todos los meses (desde `desde`, si lo tiene). Meta de Profit del mes = vol × cm1. */
export interface MetaCliente {
  /** Nombre del cliente tal como aparece en la hoja (columna Cliente). */
  cliente: string;
  /** Volumen mensual esperado (cantidad de files). */
  vol: number;
  /** CM1 en dólares: Profit esperado por file. */
  cm1: number;
  /** Mes («yyyy-MM») desde el que cuenta su cumplimiento. Los meses anteriores quedan sin
   *  cumplimiento para este cliente. Ausente = cuenta en todos los meses. */
  desde?: string;
}

/** % de la meta de Profit que hay que alcanzar en un mes para darla por cumplida
 *  (100 = toda la meta, 90 = basta con el 90 %). Uno por mes, igual para todos los
 *  clientes. Un mes que no está en la lista vale 100. */
export interface ObjetivoMes {
  /** Mes de facturación, "yyyy-MM". */
  mes: string;
  objetivo: number;
}

/** Todas las metas de Implementación juntas (tablas implementacion_metas_cliente e
 *  implementacion_objetivos; se guardan siempre juntas). */
export interface MetasImplementacionDoc {
  metas: MetaCliente[];
  objetivos: ObjetivoMes[];
  /** Correo de quien guardó por última vez, y cuándo (ISO). Vacío si nunca se guardó. */
  by: string;
  at: string;
}

/** Costo planificado de un REQ guardado en Supabase (baseline para EV/CPI). */
export interface ReqBaseline {
  costRH: number;
  costSft: number;
  savedAt: string;
}

/** Costo planificado de un item de Proyecto guardado en Supabase (baseline para EV). */
export interface ProjItemBaseline {
  boardId: string;
  cost: number;
  savedAt: string;
}

// ── Atribución de responsable (compartida por Entrega/atraso y Reproceso) ──
// Se asigna manualmente. Solo el valor "PM" (o sin asignar, en scope) penaliza la
// métrica asociada (% de Compromiso de Entregas y % de Reproceso del KPI).
// "Sin reproceso" es una opción exclusiva del dropdown de Reproceso: significa que
// la unidad no tuvo reproceso, por lo que NO penaliza (se excusa como cualquier ≠ PM).
export type DelayResponsible = "VPA" | "CKU" | "PM" | "Sponsor" | "Desarrollo" | "IT" | "Proveedor" | "BRM" | "Sin reproceso";
export interface DelayAttribution {
  responsible: DelayResponsible;
  by?: string;  // correo del admin que la asignó
  at?: string;  // ISO timestamp
}
/** Tipos de atribución persistidos por ítem, en la tabla responsible_attributions (columna kind). Los «-cku» son los responsables
 *  que un Admin elige para un Incumplido en la medición de un CKU (Players); solo afectan a su Player, no a los PM. */
export type AttributionKind = "delay" | "reproceso" | "delay-cku" | "reproceso-cku";

/** Nota (0-100) de Metodología VALOR de una persona en un mes (clave "YYYY-MM::Persona"). La pone un admin. */
export interface MetodologiaCalif {
  score: number;
  by?: string;
  at?: string;
  /** Explicación de por qué se puso esa nota (opcional, la escribe el Admin). */
  comentario?: string;
}

/** Calificación del VPA en un mes ("YYYY-MM"): la nota 0-100 de cada indicador (clave de
 *  VPA_INDICADORES en lib/vpa.ts). La pone un admin; un indicador sin nota no aparece. */
export interface VpaCalifMes {
  notas: Record<string, number>;
  by?: string;
  at?: string;
}

// ── Detalle de un atraso (tabla "Atrasos" del Status Card) ────────────────
/** Un tramo del reparto de los días de un atraso: cuántos días hábiles del
 *  atraso se atribuyen a un rol. La suma de `dias` de todos los tramos debe
 *  ser ≤ los días de atraso del step. */
export interface AtrasoReparto {
  dias: number; // días hábiles atribuidos a este rol (entero ≥ 0)
  resp: string; // rol — ver DELAY_RESPONSIBLES en lib/delay.ts, o "Sin asignar"
  /** Tramo "actual": a lo sumo UNO por reparto. Cuando pasan días nuevos sin
   *  editar el reparto (el atraso crece pero nadie reasignó), ese remanente se
   *  suma automáticamente aquí en vez de quedar sin asignar — ver
   *  foldAtrasoTramos en lib/delay.ts. Con un solo tramo no hace falta (no hay
   *  ambigüedad a quién sumarle). */
  actual?: boolean;
}

// Documentación libre de un step atrasado/stuck (tabla Atrasos): el reparto de
// los días de atraso entre roles (mismo catálogo DELAY_RESPONSIBLES que usa
// ResponsibleSelect para Entrega/atraso — VPA/CKU/PM/Sponsor/Desarrollo/IT/
// Proveedor/BRM, más "Sin asignar") y un texto explicando el motivo. Editable
// en el Status Card por quien puede «Editar valores» en el tablero del proyecto
// (Admin y su PM; features/tableros/datos/status-card.ts).
export interface AtrasoDetalle {
  reparto?: AtrasoReparto[]; // reparto de los días de atraso por rol
  responsable?: string;      // LEGACY (rol único, antes del reparto) — solo se lee si no hay `reparto`
  motivo?: string;           // texto libre
  by?: string;               // correo de quien lo guardó
  at?: string;               // ISO timestamp
}

// ── Alcance de un proyecto (Status Card) ───────────────────────────────────
/** Texto libre de "Alcance" de un board de Proyectos, editable desde el Status
 *  Card (línea nueva bajo PM/Sponsor/CKU/Estrategia). Igual que AtrasoDetalle,
 *  la edita quien puede «Editar valores» en el tablero del proyecto. */
export interface BoardAlcance {
  alcance: string; // texto libre
  by?: string;     // correo de quien lo guardó
  at?: string;     // ISO timestamp
}

/** Clase (A, B o C) que se le asignó a un Proyecto o PML en la pestaña Clasificación de
 *  Calidad & Cumplimiento (ver lib/claseProyecto.ts). Vive en la tabla `clasificacion` (Supabase),
 *  un mapa por id (de board para un Proyecto, de item para un PML). */
export interface ClaseEntry {
  clase: "A" | "B" | "C";
  by: string; // correo de quien la asignó
  at: string; // ISO timestamp
}

/** Quién, cuándo y por qué se puso un Proyecto o PML en On Hold. */
export interface OnHoldEntry {
  by: string; // correo de quien lo puso en On Hold
  at: string; // ISO timestamp
  motivo: string; // justificación (texto libre); "" en los que se pausaron antes de existir el campo
}

/** Proyectos (por id de board) y PML (por id del item) en On Hold: no cuentan en ninguna
 *  métrica (ver lib/onHold.ts). Vive en la tabla `on_hold` (Supabase). */
export interface OnHoldDoc {
  proyectos: Record<string, OnHoldEntry>;
  pml: Record<string, OnHoldEntry>;
}

/** Snapshot semanal del portafolio (Control Tower) — guardado cada lunes 8am
 *  por el cron (ver lib/weeklySnapshot.ts). doc id = "YYYY-MM-DD" del lunes. */
export interface WeeklySnapshotDoc {
  weekOf: string;                    // "YYYY-MM-DD" del lunes de esa semana
  evm: number | null;                // 0-100
  beneficioConfirmado: number;       // $ HardSaving, etapa Confirmación
  calidad: number | null;            // 0-100, "Calidad de Entregas"
  cumplimiento: number | null;       // 0-100, "Cumplimiento de Entrega"
  nps: number | null;                // -100..100
  createdAt: string;                 // ISO timestamp
}

/** Payload completo que devuelve `GET /api/dashboard`. */
export interface DashboardRaw {
  iniItems: BoardItem[];
  reqItems: BoardItem[];
  hrItems: BoardItem[]; // Directorio RH (email → nombre del recurso)
  estrategiaItems: BoardItem[]; // Board "Estrategia 🔝" (U Neg, País por estrategia)
  /** `deApp`: el tablero nació en la app (no viene de Monday): su tipo de beneficio sale de su Clase. `archivado`: oculto de la
   *  lista de /tableros (sigue contando en las métricas). */
  projBoards: { id: string; name: string; deApp?: boolean; archivado?: boolean }[];
  projRaw: ProjBoardRaw[];
  calData: CalMeetingRaw[];
  sheetRows: SheetRow[];
  baselines: Record<string, ReqBaseline>;
  projItemBaselines: Record<string, ProjItemBaseline>;
  npsRecords: NpsRecord[]; // respuestas de encuestas (Supabase) para el NPS
  delayAttributions: Record<string, DelayAttribution>; // itemId → responsable del atraso (Supabase)
  reprocesoAttributions: Record<string, DelayAttribution>; // itemId → responsable del reproceso (Supabase)
  ckuDelayAttributions?: Record<string, DelayAttribution>; // id de un Incumplido de Cumplimiento → responsable elegido para el CKU (Supabase)
  ckuReprocesoAttributions?: Record<string, DelayAttribution>; // id de un Incumplido de Calidad → responsable elegido para el CKU (Supabase)
  metodologiaCalifs: Record<string, MetodologiaCalif>; // "YYYY-MM::Persona" → nota 0-100 de Metodología VALOR (Supabase)
  atrasoDetalles: Record<string, AtrasoDetalle>; // itemId → detalle del atraso (Supabase) — tabla Atrasos
  boardAlcance: Record<string, BoardAlcance>; // boardId → Alcance del proyecto (Supabase) — Status Card
  onHold: OnHoldDoc; // Proyectos y PML en On Hold (Supabase) — fuera de toda métrica
  clases: Record<string, ClaseEntry>; // id (board o PML) → Clase A/B/C asignada a mano (Supabase) — pestaña Clasificación
  reminderLog: ReminderEnvio[]; // registro de correos "Sin Valor Def" enviados por Apps Script
  fetchedAt: string;
}

/** Una fila del registro "Envios" del Apps Script de recordatorios (Sin Valor Def). */
export interface ReminderEnvio {
  fecha: string;   // yyyy-mm-dd del envío
  itemId: string;  // id de Monday
  iniId: string;   // Ini ID (ej. "IN-030") — clave de match con IniItem.id
  nombre: string;
  para: string;    // destinatario (CKU Mail)
  cc: string;      // CC (PM)
  numero: number | null; // # de correo (1..4)
  espera: string;  // fecha En Espera
}

/** Registro agregado por Ini ID: cuántos correos y la fecha del último. */
export interface ReminderRecord { count: number; lastSent: Date | null; }

// ── Datos PROCESADOS (lado cliente) ────────────────────────────────────
export interface IniItem {
  id: string;
  name: string;
  grupo: string;
  pm: string;
  status: string;
  benefit: string;
  estado: string; // ATRASADO | PARA HOY | EN TIEMPO | APROBADA | EN_ESPERA | PLAN_FUTURO | POR_DEFINIR | CAMBIO_ESTRATEGIA | REGRESADA | NO_APROBADA | SKIP | Sin fecha
  dias: number | null;
  limite: number | null;
  deadline: Date | null;
  creacion: Date | null;
  meet1?: string;
  meet2?: string;
  espera?: string;
  pku?: string;       // checkbox PKU (marcado = no se envían recordatorios) — solo EN_ESPERA
  ckuMail?: string;   // email del CKU (destinatario del recordatorio) — solo EN_ESPERA
  cku?: string;       // nombre del CKU de la Iniciativa (relación "CKU") — base de la página Players
  sponsor?: string;   // nombre del Sponsor (lookup de la Iniciativa; Monday lo trae como email, se resuelve con el Directorio RH)
  clase?: "A" | "B" | "C"; // solo APROBADA: la clase con la que se aprobó (status PM "A" / "B" / "C")
  planFuturo?: Date | null;
  recordatorio?: Date | null;
}

/** Costo y estado de una fase REQ (base del cálculo EV/PV). */
export interface ReqPhaseInfo {
  name: string;
  cost: number;     // costo asignado a la fase (tarifa × horas, o Costo Soft en Desarrollo)
  durDays: number;  // duración planificada en días hábiles
  done: boolean;    // fase completada (cuenta en EV)
  inPv: boolean;    // según cronograma ya debería estar cerrada (cuenta en PV)
}

/** Cumplimiento de plazo de una fase: fecha real de fin vs objetivo (mismas reglas del deadline). */
export interface ReqPhaseOnTime {
  name: string;          // Valuación | Aprobación | Desarrollo | Operación
  actual: Date | null;   // fecha real de fin de la fase
  target: Date | null;   // objetivo de fin de la fase
  late: boolean;         // fin real posterior al objetivo
  slipDays: number;      // días hábiles de atraso (0 si a tiempo)
}

/** Veredicto de entrega del REQ: se evalúa la ÚLTIMA fase completada (la entrega). */
export interface ReqOnTime {
  verdict: "on-time" | "late" | "n/a"; // n/a si no hay ninguna fase con fecha real y objetivo
  deliveryPhase: string | null;         // última fase evaluada (la entrega)
  slipDays: number;                     // días hábiles de atraso de la entrega (0 si a tiempo)
  phases: ReqPhaseOnTime[];             // desglose por fase (para el tooltip)
}

export interface ReqItem {
  id: string;
  name: string;
  grupo: string;
  pm: string;
  resp: string;
  status: string;
  estrategia: string; // nombre del ítem de Estrategia 🔝 (relación board_relation_mm3g4b09)
  cku: string;        // nombre del CKU (relación board_relation_mm3gzm38, display_value)
  costRH: number;
  costSft: number;
  benefit: number;
  valueNet: number;
  tld: string;
  type: string;
  cpmEndEst: Date | null;
  creation: string;
  estado: string; // ATRASADO | PARA HOY | EN TIEMPO | EN PROCESO | CERRADO | EN_ESPERA
  deadline: Date | null;
  inicioReq: Date | null;
  inicio: Date | null;
  dias: number | null;
  limite: number | null;
  elapsed: number | null;
  expectedDays: number | null;
  estDev: Date | null;
  phases: ReqPhaseInfo[];
  onTime: ReqOnTime;
  benefitType: string; // "Benefit Type" de la Iniciativa del mismo nombre (SoftSaving/HardSaving/"")
  ev: number;
  pv: number;
  ac: number;
  spi: number | null;
  cpi: number | null;
  scope: number | null;
  vem: number | null;
}

/** Rol al que le cuenta un atraso en la medición por item (ver lib/medicionItem.ts). */
/** «desarrollador» (2026-12-17): otro desarrollo afectó al item; igual que «sponsor», su atraso no le cuenta a nadie. */
export type RolMedicion = "pm" | "cku" | "sponsor" | "desarrollador";

/** Datos de la medición por item de un proyecto de la app con plantilla nueva (Cumplimiento y Calidad por item y subitem).
 *  Su sola presencia en un item marca al PROYECTO como medido por item; sin ella (proyectos de Monday) manda la medición de siempre. */
export interface MedicionInfo {
  /** Rol de quien es dueño del item (el de su Responsable por rol); null = sin rol (cuenta al PM). */
  dueno: "pm" | "cku" | null;
  /** Rol elegido como responsable del atraso (con New Limit Date lo aprobó el Sponsor); null = sin elegir (cuenta al PM). */
  atraso: RolMedicion | null;
  /** Nombres de quienes son CKU del proyecto: a ellos les cuenta lo que se carga al rol CKU. */
  ckus: string[];
}

export interface ProjSubitem {
  /** Medición por item (proyectos de la app con plantilla nueva); ausente en los de Monday. */
  medicion?: MedicionInfo;
  id: string;
  name: string;
  pmsId: string; // ID del hito desde la columna "PMS ID" de Monday (ej. PMO-002-1)
  /** ID propio del tablero de la app (PM-003-027); ausente si el tablero no lo tiene (o los datos vienen de Monday). */
  codigo?: string;
  /** Columna «Type» del tablero de la app (Hito / Entregable / Actividad); ausente si no la tiene. */
  tipo?: string;
  status: string;
  person: string;
  responsible: string; // "Responsible" del subelemento (board_relation, display_value)
  developer: string; // "Developer" del subelemento (board_relation, display_value)
  tld: string;       // "TLD" del subelemento (lookup, display_value)
  deadline: Date | null;
  estado: string;
  startDate: Date | null;                     // fecha real de inicio del hito (solo plantilla nueva, vía Timeline; null si Monday no lo registra)
  actualEnd: Date | null;                     // "Actual End": fecha real de cierre del hito
  newLimitDate: Date | null;                  // "New Limit Date": la nueva fecha límite si se movió la original (null = vacía)
  entrega: "on-time" | "late" | null;         // a tiempo si Actual End ≤ Limit Date (solo Done)
  cost: number;
  benefit: number;
  // Campos para el dropdown de status editable (StatusSelect) — opcionales: solo
  // vienen de projProcess() sobre datos crudos de Monday; ausentes en fixtures de
  // test, donde el dropdown simplemente no se habilita.
  statusColId?: string;    // id de la columna "Status" del subitem (para la mutación)
  statusBoardId?: string;  // board OCULTO de subitems que es dueño real de este hito
  statusOptions?: string[]; // labels disponibles (desde settings_str de la columna)
  email?: string;          // email único del hito para actualizar su bitácora por correo (mismo feed que create_update)
}

export interface ProjItem {
  /** Medición por item (proyectos de la app con plantilla nueva); ausente en los de Monday. */
  medicion?: MedicionInfo;
  boardId: string;
  boardName: string;
  id: string;
  name: string;
  /** ID propio del tablero de la app (PM-003-027); ausente si el tablero no lo tiene (o los datos vienen de Monday). */
  codigo?: string;
  /** Columna «Type» del tablero de la app (Hito / Entregable / Actividad); ausente si no la tiene. */
  tipo?: string;
  grupo: string;
  pm: string;
  resp: string;
  responsible: string; // columna "Responsible" (board_relation) — fallback cuando "Resp" viene vacío
  status: string;
  deadline: Date | null;
  startDate: Date | null;                     // "Start Date": fecha real de inicio del item
  cpmStart: Date | null;                      // INICIO del rango de la columna "CPM" — NUNCA "Start Date" (ver resolveCpmStart)
  endDate: Date | null;                       // "End Date": fecha real de cierre del item
  /** "New Limit Date" del item (entregable): nueva fecha límite si se movió la original. Solo existe en los boards
   *  más nuevos (PM-016 en adelante); null/ausente = vacía. Opcional para no romper fixtures de test. */
  newLimitDate?: Date | null;
  entrega: "on-time" | "late" | null;         // a tiempo si End Date ≤ Limit Date (solo Done)
  cost: number;
  benefit: number;
  valueNet: number;
  estado: string;
  subitems: ProjSubitem[];
  // Ver nota en ProjSubitem — mismos campos opcionales para el dropdown de status.
  statusColId?: string;
  statusOptions?: string[];
  email?: string; // email único del item para actualizar su bitácora por correo
}

export interface ProjBoard {
  id: string;
  name: string;
  pm: string;
  estrategia?: string; // lookup desde la Iniciativa con el mismo nombre
  sponsor?: string;    // lookup desde la Iniciativa con el mismo nombre
  cku?: string;        // lookup desde la Iniciativa (columna "CKU")
  benefitType?: string; // "Benefit Type" de la Iniciativa (SoftSaving/HardSaving/"")
  iniClase?: "A" | "B" | "C"; // clase con la que se aprobó su Iniciativa (PM "A"/"B"/"C"); solo la sugiere la pestaña Clasificación
  archivado?: boolean; // oculto de la lista de /tableros (sigue en las métricas); «Por enviar» de /encuestas lo deja fuera
}

export interface CalMeeting {
  inicio: Date;
  fin: Date;
}

export type CalMap = Map<string, { M1: CalMeeting[]; M2: CalMeeting[] }>;

/** Una respuesta individual de la encuesta PMO. */
export interface NpsResponse {
  timestamp: string;
  email: string;
  score: number | null;   // puntaje 0-10
  category: "promoter" | "passive" | "detractor" | null;
  reason: string;
  answers: { question: string; value: string }[]; // ítems Likert respondidos
}

/** Promedio (%) de una pregunta Likert sobre todas las respuestas. */
export interface NpsQuestionAvg {
  question: string;
  avg: number;    // 0-100 (escala 20% por nivel)
  count: number;  // respuestas dadas a esta pregunta
}

/** Respuesta cruda de encuesta (Supabase) lista para el cálculo de NPS.
 *  `answers` viene indexado por id de pregunta (nps, razon, G1…H2). */
export interface NpsRecord {
  answers: Record<string, string | number>;
  pm: string;              // PM del REQ asociado (vacío para respuestas importadas del Sheet)
  invalidated: boolean;    // excluida de métricas si true
  respondentEmail: string;
  submittedAt: string;
  reqCode: string;
  /** id del step/subitem de Monday desde el que se envió la encuesta. Para las lanzadas
   *  desde un board de Proyectos es el id del SUBITEM del step "Encuesta para NPS" — es lo
   *  que permite calcular el NPS por proyecto (ver lib/projectMetrics.ts). Vacío en las
   *  importadas del Sheet. */
  reqId: string;
  /** CKU que envió la encuesta (vacío/ausente = la envió un PM). Ver SurveyDoc.cku. */
  cku?: string;
  /** token de la encuesta (SurveyDoc.token) — une 1:1 con su fila en /encuestas. Ausente en
   *  respuestas importadas del Sheet (no tienen SurveyDoc). */
  token?: string;
  /** Respuesta a una encuesta NPS de un CKU (lib/surveyCku.ts): sus preguntas son otras y cuenta solo en el Player de
   *  `cku`. `token` es el de la encuesta del CKU (CkuSurveyDoc.token). */
  ckuEncuesta?: boolean;
  /** Nombre de quien contestó (solo en las encuestas de CKU, donde cada persona lo escribe). */
  respondentName?: string;
}

/** Resultado del NPS (encuesta PMO). */
export interface NpsData {
  nps: number | null;   // -100 a 100
  promoters: number;    // respuestas 9-10
  passives: number;     // respuestas 7-8
  detractors: number;   // respuestas 0-6
  total: number;
  responses: NpsResponse[];
  questions: NpsQuestionAvg[];  // % promedio por pregunta
  overallAvg: number | null;    // promedio total de todas las preguntas
  /** Solo cuando la PMO fijó a mano el NPS de un PM por ese mes (lib/nps.ts · NPS_PM_AJUSTES): `nps` es el fijado y aquí va el
   *  que daban sus encuestas. */
  ajuste?: { calculado: number | null; mes: string };
}

/** Datos ya procesados que expone el DataContext a las páginas. */
/** Entrada del Directorio RH (para el dropdown de destinatarios de encuestas). */
export interface DirectorioEntry {
  name: string;
  email: string;
  /** Rol del Directorio RH (CKU, PM, DEV, SPONSOR, VPA…); vacío si no tiene. Con él el CPM resalta lo que es de un CKU. */
  rol?: string;
}

/** Unidad de Negocio, País y Sponsor de una Estrategia (board "Estrategia 🔝"). */
export interface EstrategiaInfo {
  uNeg: string;
  pais: string;
  sponsor: string; // nombre resuelto vía Directorio RH (la columna trae email)
}

export interface DashboardData {
  ini: IniItem[];
  req: ReqItem[];
  proj: ProjItem[];
  projBoards: ProjBoard[];
  projItemBaselines: Record<string, ProjItemBaseline>;
  calMap: CalMap;
  nps: NpsData;                // NPS global (fuente: Supabase)
  npsRecords: NpsRecord[];     // respuestas crudas para NPS por PM
  delayAttributions: Record<string, DelayAttribution>; // itemId → responsable del atraso
  reprocesoAttributions: Record<string, DelayAttribution>; // itemId → responsable del reproceso
  ckuDelayAttributions?: Record<string, DelayAttribution>; // id de un Incumplido de Cumplimiento → responsable elegido para el CKU
  ckuReprocesoAttributions?: Record<string, DelayAttribution>; // id de un Incumplido de Calidad → responsable elegido para el CKU
  metodologiaCalifs: Record<string, MetodologiaCalif>; // "YYYY-MM::Persona" → nota 0-100 de Metodología VALOR
  atrasoDetalles: Record<string, AtrasoDetalle>; // itemId → detalle del atraso — tabla Atrasos
  boardAlcance: Record<string, BoardAlcance>; // boardId → Alcance del proyecto — Status Card
  /** Proyectos y PML en On Hold. En el `data` que ven las métricas ya vienen EXCLUIDOS (ver
   *  aplicarOnHold); este mapa se conserva para saber cuáles son. */
  onHold: OnHoldDoc;
  /** Clase A/B/C asignada a mano a un Proyecto o PML, por id. Lo que no está aquí usa la clase
   *  por defecto (ver lib/claseProyecto.ts). */
  clases: Record<string, ClaseEntry>;
  directorio: DirectorioEntry[];
  /** nombres normalizados del Equipo de Desarrollo Interno + Externo (Directorio RH) —
   *  filtra los hitos de plantilla nueva en "Desarrollo Timelines" (ver devTimeline.ts). */
  devTeamRoster: Set<string>;
  /** nombre-normalizado de Estrategia → { U Neg, País }. */
  estrategiaMap: Map<string, EstrategiaInfo>;
  /** Ini ID → { count, lastSent } de correos "Sin Valor Def" ya enviados. */
  reminderMap: Map<string, ReminderRecord>;
  fetchedAt: Date;
}
