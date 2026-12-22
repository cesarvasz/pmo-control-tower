// Quién puede pedirle el Status Card al bot y a qué página de la app lo lleva el enlace de la tarjeta. Ya no hay página propia del
// Status Card (era /resumen-ejecutivo): se abre como ventana con ?statusCard=<id> encima de una página donde la app lo enlaza.
// Puro (cliente y servidor).

import type { Permissions } from "@/lib/permissions";
import { tieneAccionTableros } from "@/features/tableros/dominio/acciones";

/** Las páginas desde las que la app abre el Status Card de un proyecto, en orden de preferencia para el enlace del bot. */
export function paginaDelStatusCard(perms: Permissions | undefined): "portafolio" | "prioridades" | "tableros" | null {
  if (perms?.pages?.portafolio) return "portafolio";
  if (perms?.pages?.prioridades) return "prioridades";
  if (tieneAccionTableros(perms, "tableros_ver")) return "tableros";
  return null;
}

/** El enlace de la tarjeta: abre la ventana del Status Card encima de esa página (en Tableros, con el proyecto abierto). */
export function enlaceStatusCard(origen: string, perms: Permissions | undefined, boardId: string): string {
  const id = encodeURIComponent(boardId);
  const pagina = paginaDelStatusCard(perms) ?? "portafolio";
  return pagina === "tableros"
    ? `${origen}/tableros?proyecto=${id}&statusCard=${id}`
    : `${origen}/${pagina}?statusCard=${id}`;
}
