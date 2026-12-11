// REGISTRO de acciones globales de Tableros (capa 1 de permisos). Tableros ya está en el catálogo de
// la app (src/lib/registry.ts): estas acciones salen de aquí a ACTIONS, así que desde /roles se le
// pueden dar a cualquier rol, y la página /tableros está en el menú (requiere «tableros_ver»).
// Quien tenga "manage_roles" (Admin) conserva todas por el puente de abajo.

import type { Permissions } from "@/lib/permissions";

export interface AccionTableros {
  clave: string;
  etiqueta: string;
  descripcion: string;
}

export const ACCIONES_TABLEROS: AccionTableros[] = [
  { clave: "tableros_ver", etiqueta: "Entrar a Tableros", descripcion: "Ver la página de Tableros y abrir cualquier tablero (qué ve y edita adentro lo deciden los permisos de cada tablero)." },
  { clave: "tableros_crear", etiqueta: "Crear tableros", descripcion: "Crear tableros nuevos, en blanco o desde una plantilla." },
  { clave: "plantillas_administrar", etiqueta: "Administrar plantillas", descripcion: "Guardar tableros como plantilla, editarlas y archivarlas." },
  { clave: "directorio_administrar", etiqueta: "Administrar el directorio", descripcion: "Importar y editar las personas del directorio y ligarlas a usuarios." },
  { clave: "presupuesto_administrar", etiqueta: "Presupuesto del proyecto", descripcion: "Ver el presupuesto y el costo real de un proyecto, editar el borrador y registrar costos directos." },
  { clave: "presupuesto_aprobar", etiqueta: "Aprobar presupuesto y validar costos", descripcion: "Aprobar el presupuesto de un proyecto y validar o rechazar los costos directos registrados." },
  { clave: "permisos_tableros_administrar", etiqueta: "Administrar permisos de tableros", descripcion: "Decidir qué rol ve y edita qué tablero o categoría." },
];

/** Acción que da TODAS las de arriba (Admin). */
export const ACCION_PUENTE = "manage_roles";

export function tieneAccionTableros(perms: Permissions | undefined, clave: string): boolean {
  return !!perms?.actions?.[clave] || !!perms?.actions?.[ACCION_PUENTE];
}
