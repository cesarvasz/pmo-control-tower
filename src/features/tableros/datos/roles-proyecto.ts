// SOLO SERVIDOR. Quién tiene cada rol (PM, CKU) en un proyecto que nació de una iniciativa: lo que dice HOY la iniciativa en el tablero de Iniciativas.
// Se lee con el acceso del sistema (el usuario ya tiene permiso sobre el proyecto; aquí solo se toman los ids de las personas del PM y del CKU).

import { columnasNuevaIni } from "../dominio/nueva-iniciativa";
import { rolesDeIniciativa, type PersonasPorRol } from "../dominio/roles-proyecto";
import { ErrorTablero } from "./errores";
import { ACCESO_SISTEMA_INICIATIVAS, tableroDeIniciativas } from "./iniciativas-app";
import { buscarIniciativa } from "./iniciativa-del-proyecto";
import { leerTablero } from "./tableros";

export async function rolesDelProyecto(tablero: { desdeIniciativa?: string | null }): Promise<PersonasPorRol> {
  const iniId = tablero.desdeIniciativa;
  if (!iniId) throw new ErrorTablero(409, "Este proyecto no nació de una iniciativa: no sé quién es su PM ni su CKU.");
  const tableroId = await tableroDeIniciativas();
  if (!tableroId) throw new ErrorTablero(404, "No hay tablero de Iniciativas");
  const t = await leerTablero(tableroId, ACCESO_SISTEMA_INICIATIVAS);
  const ini = t ? buscarIniciativa(t, iniId) : null;
  if (!t || !ini) throw new ErrorTablero(404, `La iniciativa ${iniId} ya no está en el tablero de Iniciativas`);
  return rolesDeIniciativa(columnasNuevaIni(t.columnas), ini);
}
