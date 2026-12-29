// src/lib/registry.ts
// CATÁLOGO CENTRAL de páginas y acciones gobernadas por permisos.
//
// ▸ Para AGREGAR UNA PÁGINA nueva: añade una entrada a PAGES (key/label/href/icon).
//   Si necesita una ACCIÓN en vez de permiso de página, agrega requiredAction.
//   La página aparecerá en el editor de grupos y en el gating automáticamente.
// ▸ Para AGREGAR UNA ACCIÓN nueva: añade una entrada a ACTIONS.
//
// Los GRUPOS son DINÁMICOS (Supabase). La resolución/armado del menú recibe la
// lista de grupos como parámetro (módulo PURO cliente+servidor).

import type { Group, Permissions, Role } from "@/lib/permissions";
import { ACCIONES_TABLEROS } from "@/features/tableros/dominio/acciones";

export interface PageDef {
  key: string;
  label: string;
  href: string;
  icon: string;
  /**
   * Si está presente, el acceso a esta página se verifica con esta ACCIÓN
   * (en vez del permiso de página). Útil para páginas de administración.
   */
  requiredAction?: string;
  /**
   * Página pública: visible para todos POR DEFECTO (incluido un rol sin
   * páginas, como el de los usuarios nuevos), salvo que el rol la desmarque
   * explícitamente (pages[key] === false). Para contenido informativo/de
   * referencia (no datos sensibles).
   */
  public?: boolean;
}

export interface ActionDef {
  key: string;
  label: string;
  description: string;
}

// ── Páginas (contenido + administración) ──────────────────────────────
// Las páginas con requiredAction se muestran en el sidebar cuando el usuario
// tiene esa acción, y pueden asignarse libremente a cualquier grupo.
export const PAGES: PageDef[] = [
  { key: "overview",    label: "Control Tower", href: "/",         icon: "control-tower" },
  { key: "valor",       label: "VALOR",         href: "/valor",    icon: "💰", public: true },
  { key: "players",     label: "Players",       href: "/players",  icon: "🏆" },
  // El catálogo de objetivos estratégicos al que se ligan los proyectos (tablero «Estrategia»). Qué ve y edita cada rol adentro
  // lo deciden las reglas del tablero. Ver features/tableros/datos/puerta.ts.
  { key: "estrategia", label: "Estrategia", href: "/estrategia", icon: "🎯" },
  // Las personas (ex Directorio RH de Monday): rol, grupo, horas y su liga con el usuario. Verla: esta página; cambiarla: Admin.
  { key: "directorio", label: "Directorio", href: "/directorio", icon: "👥" },
  // Informe de la reunión diaria del PMO (indicadores, necesidades de ayuda, atascos). Verla: esta página;
  // escribir y cerrar la reunión: la acción edit_reunion_diaria.
  { key: "reunion-diaria", label: "Reunión Diaria", href: "/reunion-diaria", icon: "☀" },
  // Tablero de la reunión de los lunes con Gerencia General: una pestaña por prioridad del año (tablero Estrategia, con «Año»)
  // con su Sponsor, PM, salud, hitos y CPM de lo que tiene ligado. Verla: esta página. 2026-12-29: se llama «Prioridades C807 2027»
  // (antes «Prioridades GG») con una chincheta verde C807 (dibujo en components/IconoPagina.tsx; pedido del usuario); la clave y la
  // ruta no cambian.
  { key: "prioridades", label: "Prioridades C807 2027", href: "/prioridades", icon: "chincheta-c807" },
  // El Status Card (línea de tiempo) de los proyectos según quién entra (2026-12-29): Admin todos; Sponsor, los de sus prioridades
  // completos; CKU, solo sus entregables (donde es el Responsable). Ver features/tableros/dominio/cpm-vista.ts.
  { key: "cpm",         label: "CPM",           href: "/cpm",      icon: "🗓️" },
  { key: "visor",       label: "Visor",         href: "/visor",    icon: "🛃", public: true },
  { key: "encuestas",   label: "Encuestas",     href: "/encuestas", icon: "📋" },
  { key: "roi",         label: "ROI",           href: "/roi",       icon: "📈" },
  { key: "usuarios",    label: "Usuarios",      href: "/usuarios",  icon: "⚙", requiredAction: "manage_users" },
  { key: "roles",       label: "Roles",         href: "/roles",     icon: "🛡", requiredAction: "manage_roles" },
  { key: "grupos",      label: "Grupos",        href: "/grupos",    icon: "🗂", requiredAction: "manage_roles" },
  { key: "calidad-cumplimiento", label: "Calidad & Cumplimiento", href: "/calidad-cumplimiento", icon: "🎯" },
  // Los tableros propios de la app (pestañas Tableros, Plantillas, Directorio, Permisos…). Se entra con la acción «tableros_ver»
  // (se le da a un rol desde /roles); lo demás lo gobiernan las otras acciones de Tableros y los permisos de cada tablero.
  { key: "tableros", label: "Tableros", href: "/tableros", icon: "🗃", requiredAction: "tableros_ver" },
];

// ── Acciones (lo que un rol puede HACER) ───────────────────────────────
export const ACTIONS: ActionDef[] = [
  { key: "manage_users", label: "Gestionar usuarios", description: "Ver usuarios y asignarles roles." },
  { key: "manage_roles", label: "Gestionar roles",    description: "Crear, editar y eliminar roles, grupos y sus permisos." },
  { key: "edit_on_hold", label: "Poner Proyectos y PML en On Hold", description: "Pausar un Proyecto o un PML (On Hold) y reactivarlo. Mientras está en On Hold no cuenta en ninguna métrica." },
  { key: "edit_clasificacion", label: "Clasificar Proyectos y PML (Clase A, B o C)", description: "Asignar la Clase A, B o C de cada Proyecto y PML desde la pestaña Clasificación de Calidad & Cumplimiento." },
  { key: "edit_implementacion_metas", label: "Editar cumplimiento de Implementación", description: "Capturar y modificar el cumplimiento por cliente (Vol y CM1) y el % a alcanzar por mes de la pestaña Implementación en ROI." },
  { key: "edit_reunion_diaria", label: "Editar la Reunión Diaria", description: "Elegir el backup de quien informa, escribir las buenas noticias, las necesidades de ayuda y los atascos de la Reunión Diaria, y cerrar la reunión del día (guarda la foto del informe)." },
  { key: "prioridades_ver_todas", label: "Ver todas las Prioridades C807", description: "En Prioridades C807, ver todas las prioridades (con sus acuerdos y riesgos). Sin esta acción, cada quien ve solo las prioridades donde es el Sponsor en el tablero Estrategia." },
  { key: "edit_acuerdos_gg", label: "Registrar acuerdos de Prioridades C807", description: "Agregar acuerdos (acuerdo, responsable y fecha) en cada prioridad del tablero de Prioridades C807 y marcarlos Cumplido o Desestimado. Verlos no la necesita: basta la página." },
  { key: "schedule_meetings", label: "Agendar reuniones de Iniciativas (Google Calendar)", description: "Agendar, reprogramar y cancelar la Meeting 1 y la Meeting 2 de una iniciativa desde la app, en el Google Calendar del propio usuario (con Meet e invitaciones por correo). Un PM solo agenda las iniciativas donde es el PM; Admin, cualquiera." },
  // Acciones globales de Tableros (se definen en features/tableros/dominio/acciones.ts).
  ...ACCIONES_TABLEROS.map((a) => ({ key: a.clave, label: a.etiqueta, description: a.descripcion })),
];

// Páginas "puras" (sin requiredAction) — las únicas que van en el mapa de
// permisos de un rol (las de acción se controlan solo via actions).
const CONTENT_PAGES = PAGES.filter((p) => !p.requiredAction && !p.public);

/** Mapea una ruta a su PageDef completa (para el gating). */
export function pageByHref(pathname: string): PageDef | undefined {
  return PAGES.find((p) => p.href === pathname);
}

/** Mapea una clave a su PageDef (para buildNav). */
export function pageByKey(key: string): PageDef | undefined {
  return PAGES.find((p) => p.key === key);
}

/** Mapea una ruta a su clave de página de contenido (sin requiredAction). */
export function pathToPageKey(pathname: string): string | null {
  return CONTENT_PAGES.find((p) => p.href === pathname)?.key ?? null;
}

/** ¿El usuario con estos permisos puede ver esta página? Misma regla usada
 *  por el sidebar y por el gating de (app)/layout.tsx. */
export function canSeePage(perms: Permissions | undefined, page: PageDef): boolean {
  if (page.public) return perms?.pages?.[page.key] !== false;
  if (page.requiredAction) return !!perms?.actions?.[page.requiredAction];
  return !!perms?.pages?.[page.key];
}

// ── Resolución: aplana los grupos concedidos a sus páginas ─────────────
export function resolvePermissions(stored: Permissions, groups: Group[]): Permissions {
  const pages = { ...stored.pages };
  for (const g of groups) {
    if (!stored.groups?.[g.id]) continue;
    for (const k of g.pageKeys) pages[k] = true;
  }
  return { pages, actions: { ...stored.actions }, groups: { ...stored.groups } };
}

// ── Construcción del menú lateral ─────────────────────────────────────
export interface NavLeaf { href: string; label: string; icon: string; }
export type NavNode =
  | { type: "item";  item: NavLeaf }
  | { type: "group"; key: string; label: string; icon: string; items: NavLeaf[] };

/**
 * Árbol de navegación filtrado por permisos. Las páginas de contenido se
 * muestran según perms.pages; las de acción según perms.actions.
 * Primero van las páginas sueltas, luego los grupos.
 */
export function buildNav(perms: Permissions | undefined, groups: Group[]): NavNode[] {
  const nodes: NavNode[] = [];
  const grouped = new Set(groups.flatMap((g) => g.pageKeys));

  // Páginas sueltas primero.
  for (const p of PAGES) {
    if (!grouped.has(p.key) && canSeePage(perms, p)) {
      nodes.push({ type: "item", item: { href: p.href, label: p.label, icon: p.icon } });
    }
  }

  // Grupos después.
  for (const g of groups) {
    const items: NavLeaf[] = [];
    for (const key of g.pageKeys) {
      const p = pageByKey(key);
      if (p && canSeePage(perms, p)) items.push({ href: p.href, label: p.label, icon: p.icon });
    }
    if (items.length) nodes.push({ type: "group", key: g.id, label: g.name, icon: g.icon, items });
  }

  return nodes;
}

// ── Helpers para construir permisos ───────────────────────────────────
function allContentPages(value: boolean): Record<string, boolean> {
  return Object.fromEntries(CONTENT_PAGES.map((p) => [p.key, value]));
}
function allActions(value: boolean): Record<string, boolean> {
  return Object.fromEntries(ACTIONS.map((a) => [a.key, value]));
}

/** Rellena un permiso parcial con TODAS las páginas de contenido y acciones
 *  del catálogo (las faltantes en false). Los grupos se conservan tal cual. */
export function withCatalog(p: Permissions): Permissions {
  return {
    pages:   { ...allContentPages(false), ...p.pages },
    actions: { ...allActions(false),      ...p.actions },
    groups:  { ...p.groups },
  };
}

// ── Roles base sembrados al inicializar ──────────────────────────────
export const DEFAULT_ROLES: Role[] = [
  {
    id: "admin",
    name: "Administrador",
    isSystem: true,
    permissions: { pages: allContentPages(true), actions: allActions(true), groups: {} },
  },
  {
    id: "viewer",
    name: "Lector",
    isSystem: true,
    permissions: { pages: { overview: true }, actions: {}, groups: {} },
  },
];

export const BOOTSTRAP_ADMIN_ROLE_ID  = "admin";
export const DEFAULT_NEW_USER_ROLE_ID = "viewer";
export const BOOTSTRAP_ADMIN_GROUP_ID = "administracion";

/**
 * Reconciliación del rol Administrador del sistema: SIEMPRE debe tener todo el
 * catálogo vigente (páginas de contenido + acciones), aunque el rol se haya
 * sembrado antes de que existieran páginas nuevas. Evita que al agregar una
 * página el admin pierda acceso hasta re-otorgársela. Los demás roles se
 * devuelven tal cual (ahí sí aplica la granularidad configurada). */
export function reconcileSystemAdmin(role: Role): Role {
  if (role.id !== BOOTSTRAP_ADMIN_ROLE_ID) return role;
  return {
    ...role,
    permissions: {
      pages:   { ...role.permissions.pages,   ...allContentPages(true) },
      actions: { ...role.permissions.actions, ...allActions(true) },
      groups:  { ...role.permissions.groups },
    },
  };
}
