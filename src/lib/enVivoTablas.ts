// src/lib/enVivoTablas.ts
// Avisos en vivo, la parte PURA (cliente y pruebas): qué tablas avisan cuando cambian —los triggers de
// supabase/migrations/20261222170000_avisos_en_vivo.sql— y de cuáles depende cada lectura de /api. Con esto una pantalla
// sabe si un aviso le toca: el tablero PM-007 abierto no se vuelve a pedir porque alguien editó una celda del PM-012.
//
// Ruta GET nueva que muestre datos compartidos → agrégala a RUTAS. Tabla nueva → su trigger en una migración y aquí.

/** Tablas de un tablero: su aviso dice de qué tablero es. */
export const TABLAS_DE_TABLERO = [
  "tableros", "tablero_grupos", "tablero_columnas", "elementos", "elemento_archivos", "elemento_comentarios",
  "tablero_solicitudes_fecha", "tablero_permisos", "costos_software", "costos_reales", "presupuestos",
  // Minutas de llamadas (2026-12-24, supabase/migrations/20261224120000_minutas.sql) y las partes de las grabadas en la app
  // (2026-12-28, 20261228120000_minutas_grabacion.sql).
  "minutas", "minuta_acciones", "minuta_partes",
  // Riesgos del proyecto (2026-12-29, 20261229120000_riesgos.sql).
  "riesgos",
] as const;

/** Las demás tablas con aviso (sin tablero). */
export const TABLAS_GLOBALES = [
  "presupuesto_partidas", "categorias_costo", "plantillas", "personas", "directorio_campos", "directorio_costos_rol",
  "pm_backups", "app_users", "roles", "menu_groups", "responsible_attributions", "metodologia_califs", "atraso_detalles",
  "board_alcance", "on_hold", "clasificacion", "surveys", "survey_responses", "cku_surveys", "cku_survey_responses",
  "reuniones", "reunion_diaria", "reunion_items", "reunion_planes_atasco", "buenas_noticias_suplentes", "vpa_califs",
  "implementacion_metas_cliente", "implementacion_objetivos", "preprod_restore_dates", "weekly_snapshots",
  // Acuerdos de Prioridades GG (2026-12-29, 20261229180000_prioridad_acuerdos.sql).
  "prioridad_acuerdos",
] as const;

export type TablaViva = (typeof TABLAS_DE_TABLERO)[number] | (typeof TABLAS_GLOBALES)[number];

const TODAS = new Set<string>([...TABLAS_DE_TABLERO, ...TABLAS_GLOBALES]);
/** El canal privado de Realtime por donde llegan los avisos. */
export const TEMA_CAMBIOS = "pmo-cambios";
/** Mismo formato que acepta el trigger para la cabecera x-pmo-origen. */
export const FORMATO_ORIGEN = /^[A-Za-z0-9-]{8,64}$/;

export interface Cambio {
  tabla: TablaViva;
  /** El tablero del cambio (tablas de tablero). null = la tabla no es de un tablero, o el cambio vale para todos. */
  tablero: string | null;
  /** Lo hizo esta misma pestaña: ya lo ve (la pantalla que lo hizo se encargó de mostrarlo). */
  propio: boolean;
}

/** El aviso de la base → Cambio. null si no tiene la forma esperada (tabla desconocida, payload raro). */
export function cambioDeAviso(payload: unknown, miOrigen: string): Cambio | null {
  if (!payload || typeof payload !== "object") return null;
  const p = payload as { tabla?: unknown; tablero?: unknown; origen?: unknown };
  if (typeof p.tabla !== "string" || !TODAS.has(p.tabla)) return null;
  return {
    tabla: p.tabla as TablaViva,
    tablero: typeof p.tablero === "string" && p.tablero ? p.tablero : null,
    propio: typeof p.origen === "string" && p.origen === miOrigen,
  };
}

/** De qué depende una lectura. Con `tablero`, de las tablas de tablero solo cuentan los cambios de ESE tablero. */
export interface Dependencia {
  tablas: ReadonlySet<TablaViva>;
  tablero: string | null;
}

const T = (...tablas: TablaViva[]): ReadonlySet<TablaViva> => new Set(tablas);

/** Lo que trae un tablero abierto (GET /api/tableros/tableros/[id]): estructura, elementos, archivos, conteo de la
 *  bitácora, solicitudes de fecha, costos de software, personas y costos por rol (fórmulas), plantilla (pasos del
 *  entregable, CPM bloqueado) y quién puede qué (permisos, roles, backups de PM). */
const VISTA_TABLERO = T(
  "tableros", "tablero_grupos", "tablero_columnas", "elementos", "elemento_archivos", "elemento_comentarios",
  "tablero_solicitudes_fecha", "tablero_permisos", "costos_software", "personas", "directorio_campos",
  "directorio_costos_rol", "plantillas", "pm_backups", "roles",
);

/** El dashboard (GET /api/dashboard): todos los tableros (con sus archivos, por las fórmulas), el directorio y lo de la
 *  app que entra a las métricas (atribuciones, metodología, atrasos, alcance, On Hold, Clase, NPS, reuniones). */
export const TABLAS_DASHBOARD = T(
  "tableros", "tablero_grupos", "tablero_columnas", "elementos", "elemento_archivos", "personas",
  "responsible_attributions", "metodologia_califs", "atraso_detalles", "board_alcance", "on_hold", "clasificacion",
  "surveys", "survey_responses", "cku_surveys", "cku_survey_responses", "reuniones",
);

const ID = "([0-9a-f-]{36})";

/** Ruta (sin ?query) → de qué depende. `porTablero`: el grupo de la ruta con el id del tablero. Va la más específica primero. */
const RUTAS: { patron: RegExp; tablas: ReadonlySet<TablaViva>; porTablero?: boolean }[] = [
  { patron: new RegExp(`^/api/tableros/tableros/${ID}$`, "i"), tablas: VISTA_TABLERO, porTablero: true },
  { patron: new RegExp(`^/api/tableros/tableros/${ID}/bitacora$`, "i"), tablas: T("elemento_comentarios", "elemento_archivos"), porTablero: true },
  // Minutas de llamadas: la lista (y la transcripción con ?minuta=) de ESE tablero.
  { patron: new RegExp(`^/api/tableros/tableros/${ID}/minutas$`, "i"), tablas: T("minutas", "minuta_acciones", "minuta_partes"), porTablero: true },
  // Riesgos del proyecto: la lista de ESE tablero (el responsable sale del directorio).
  { patron: new RegExp(`^/api/tableros/tableros/${ID}/riesgos$`, "i"), tablas: T("riesgos", "personas"), porTablero: true },
  // /cpm: qué proyectos y entregables ve el usuario (sus responsables, los grupos y los proyectos).
  { patron: /^\/api\/cpm$/i, tablas: T("elementos", "tablero_grupos", "tableros", "personas") },
  // Campanita: los riesgos vencidos del usuario, de cualquier tablero.
  { patron: /^\/api\/tableros\/riesgos\/alertas$/i, tablas: T("riesgos") },
  // El historial sale de tablero_historial, que no avisa: siempre cambia junto con su elemento.
  { patron: new RegExp(`^/api/tableros/tableros/${ID}/historial$`, "i"), tablas: T("elementos", "tablero_columnas", "tablero_grupos"), porTablero: true },
  { patron: new RegExp(`^/api/tableros/tableros/${ID}/datos-faltantes$`, "i"), tablas: T("tableros", "tablero_grupos", "tablero_columnas", "elementos", "personas", "costos_software"), porTablero: true },
  { patron: new RegExp(`^/api/tableros/tableros/${ID}/presupuesto$`, "i"), tablas: T("presupuestos", "presupuesto_partidas", "costos_reales", "categorias_costo", "elementos"), porTablero: true },
  // La iniciativa de origen vive en OTRO tablero (Iniciativas): cuenta cualquiera.
  { patron: new RegExp(`^/api/tableros/tableros/${ID}/iniciativa$`, "i"), tablas: T("tableros", "tablero_columnas", "elementos") },
  // «Prioridad GG» del proyecto: sale de los tableros Estrategia, Iniciativas y PML y de los demás proyectos: cuenta cualquiera.
  { patron: new RegExp(`^/api/tableros/tableros/${ID}/prioridad$`, "i"), tablas: T("tableros", "tablero_columnas", "elementos") },
  { patron: /^\/api\/tableros\/tableros$/, tablas: T("tableros", "elementos", "tablero_permisos", "pm_backups", "roles", "personas") },
  // Carga de los Responsables (2026-12-23): las tareas de todos los proyectos y quién puede ver cuáles.
  { patron: /^\/api\/tableros\/carga$/, tablas: T("tableros", "tablero_columnas", "elementos", "tablero_permisos", "pm_backups", "roles", "personas") },
  { patron: /^\/api\/tableros\/plantillas$/, tablas: T("plantillas") },
  { patron: /^\/api\/tableros\/personas\/costos-rol$/, tablas: T("directorio_costos_rol") },
  { patron: /^\/api\/tableros\/personas\/campos$/, tablas: T("directorio_campos") },
  { patron: /^\/api\/tableros\/personas$/, tablas: T("personas", "app_users", "directorio_campos", "directorio_costos_rol") },
  { patron: /^\/api\/tableros\/permisos$/, tablas: T("tablero_permisos", "roles", "tableros") },
  { patron: /^\/api\/backups$/, tablas: T("pm_backups", "personas", "app_users", "roles", "tableros") },
  { patron: /^\/api\/iniciativas\/clase$/, tablas: T("plantillas", "tableros") },
  { patron: /^\/api\/aprobaciones$/, tablas: T("tablero_solicitudes_fecha", "tableros", "personas") },
  { patron: /^\/api\/prioridades$/, tablas: T("tableros", "tablero_grupos", "tablero_columnas", "elementos", "personas") },
  // Prioridades GG · «Riesgos principales y mitigación»: los riesgos abiertos de los proyectos ligados.
  { patron: /^\/api\/prioridades\/riesgos$/, tablas: T("riesgos", "personas", "tableros") },
  // Prioridades GG · «Acuerdos» de una prioridad (y los responsables del formulario).
  { patron: /^\/api\/prioridades\/acuerdos$/, tablas: T("prioridad_acuerdos", "personas") },
  // Campanita: los acuerdos vencidos de los que el usuario es responsable.
  { patron: /^\/api\/prioridades\/acuerdos\/alertas$/i, tablas: T("prioridad_acuerdos", "elementos") },
  { patron: /^\/api\/reuniones$/, tablas: T("reuniones") },
  { patron: /^\/api\/surveys(\/.*)?$/, tablas: T("surveys", "survey_responses") },
  { patron: /^\/api\/surveys-cku(\/.*)?$/, tablas: T("cku_surveys", "cku_survey_responses") },
  { patron: /^\/api\/roles$/, tablas: T("roles") },
  { patron: /^\/api\/users$/, tablas: T("app_users", "roles") },
  { patron: /^\/api\/groups$/, tablas: T("menu_groups") },
  { patron: /^\/api\/me$/, tablas: T("app_users", "roles", "menu_groups") },
  { patron: /^\/api\/vpa$/, tablas: T("vpa_califs") },
  { patron: /^\/api\/reunion-diaria$/, tablas: T("reunion_diaria", "reunion_items", "reunion_planes_atasco") },
  { patron: /^\/api\/buenas-noticias$/, tablas: T("buenas_noticias_suplentes") },
  { patron: /^\/api\/preprod-restore-dates$/, tablas: T("preprod_restore_dates") },
  { patron: /^\/api\/weekly-snapshots$/, tablas: T("weekly_snapshots") },
  { patron: /^\/api\/roi\/implementacion\/metas$/, tablas: T("implementacion_metas_cliente", "implementacion_objetivos") },
  { patron: /^\/api\/dashboard$/, tablas: TABLAS_DASHBOARD },
];

/** De qué depende la lectura de esa URL (de /api, con o sin ?query). null = no se actualiza en vivo (no la conocemos o
 *  no muestra datos compartidos, p. ej. las de los Apps Script). */
export function dependenciaDe(url: string): Dependencia | null {
  const ruta = url.split(/[?#]/)[0];
  for (const r of RUTAS) {
    const m = r.patron.exec(ruta);
    if (m) return { tablas: r.tablas, tablero: r.porTablero ? m[1].toLowerCase() : null };
  }
  return null;
}

/** ¿El cambio le toca a esa lectura? `relacionados`: otros tableros que también muestra (los ligados de sus fórmulas y
 *  espejos). Un cambio sin tablero (directorio, permisos de toda una categoría…) le toca a cualquiera que use esa tabla. */
export function leToca(dep: Dependencia, c: Cambio, relacionados?: Iterable<string>): boolean {
  if (!dep.tablas.has(c.tabla)) return false;
  if (!dep.tablero || !c.tablero) return true;
  const tablero = c.tablero.toLowerCase();
  if (tablero === dep.tablero) return true;
  for (const r of relacionados ?? []) if (r.toLowerCase() === tablero) return true;
  return false;
}
