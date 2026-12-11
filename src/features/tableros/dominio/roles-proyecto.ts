// Responsable por ROL (2026-12-11). Lógica PURA.
//
// Un elemento (item o subelemento) puede tener como responsable a «quien tenga el rol PM / CKU» del proyecto, en vez de una persona fija.
// El elemento guarda el rol (`responsableRol`) y la columna Responsable guarda a la persona de ese rol (para que salga su nombre y siga
// valiendo «solo lo mío»). Al crear el proyecto desde una iniciativa se resuelve con el PM y el CKU de la iniciativa; si después cambia
// alguno, «Reasignar roles» actualiza solo los elementos marcados con ese rol.
//
// Sponsor no es un rol de este tipo: en Iniciativas es un espejo (un dato del directorio del CKU), no una persona elegida.

import type { DefinicionTablero } from "./definicion";
import type { ColumnasNuevaIni } from "./nueva-iniciativa";
import { conRol } from "./responsables";
import type { Elemento } from "./tablero";

export const ROLES_PROYECTO = [
  { clave: "pm", etiqueta: "PM" },
  { clave: "cku", etiqueta: "CKU" },
] as const;

export type RolProyecto = (typeof ROLES_PROYECTO)[number]["clave"];

/** Las personas (ids del directorio) que tienen cada rol en un proyecto. */
export type PersonasPorRol = Record<RolProyecto, string[]>;

export const esRolProyecto = (v: unknown): v is RolProyecto => ROLES_PROYECTO.some((r) => r.clave === v);

export const etiquetaRol = (rol: RolProyecto): string => ROLES_PROYECTO.find((r) => r.clave === rol)!.etiqueta;

/** Un rol sin persona queda como lista vacía; los ids se limpian (texto, sin repetidos). */
export function personasPorRol(parcial: Partial<Record<RolProyecto, unknown>>): PersonasPorRol {
  const ids = (v: unknown) => [...new Set(Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && !!x) : [])];
  return { pm: ids(parcial.pm), cku: ids(parcial.cku) };
}

/**
 * La definición de la plantilla con el Responsable de cada elemento marcado con un rol ya resuelto: la persona (o personas) de ese rol.
 * Un rol sin persona deja el Responsable como estaba. La marca (`responsableRol`) se conserva para poder reasignar después.
 */
export function definicionConRoles(def: DefinicionTablero, roles: PersonasPorRol): DefinicionTablero {
  if (!def.elementos.some((e) => e.responsableRol)) return def;
  const responsable = (nivel: "item" | "sub") => def.columnas.find((c) => c.nivel === nivel && c.rol === "responsable" && c.tipo === "persona");
  const porNivel = { item: responsable("item"), sub: responsable("sub") };
  return {
    ...def,
    elementos: def.elementos.map((e) => {
      if (!e.responsableRol) return e;
      const personas = roles[e.responsableRol];
      const col = porNivel[e.padre ? "sub" : "item"];
      if (!col || !personas.length) return e;
      return { ...e, valores: { ...e.valores, [col.clave]: personas } };
    }),
  };
}

/** ¿El valor actual del Responsable ya es el de ese rol (mismas personas, en cualquier orden)? */
export function mismasPersonas(actual: unknown, esperadas: string[]): boolean {
  const a = Array.isArray(actual) ? actual.filter((x): x is string => typeof x === "string") : [];
  return a.length === esperadas.length && esperadas.every((x) => a.includes(x));
}

/** `personas` = el valor COMPLETO que queda en el Responsable: la persona del rol al frente (principal) y los secundarios que ya tenía. */
const mismaLista = (a: unknown, b: string[]): boolean => Array.isArray(a) && a.length === b.length && a.every((x, i) => x === b[i]);

export interface CambioRol { elementoId: string; rol: RolProyecto; personas: string[] }

/**
 * Qué elementos cambian al reasignar roles: los marcados con un rol cuyo Responsable principal no es ya la persona de ese rol. Los secundarios se conservan.
 * Un rol sin persona no cambia nada (no se deja a un elemento sin responsable por falta de dato). `sinPersona`: roles marcados que no tienen persona.
 */
export function planReasignar(
  elementos: { id: string; responsableRol: string | null; valorResponsable: unknown }[], roles: PersonasPorRol,
): { cambios: CambioRol[]; marcados: number; sinPersona: RolProyecto[] } {
  const marcados = elementos.filter((e) => esRolProyecto(e.responsableRol));
  const cambios: CambioRol[] = [];
  const sin = new Set<RolProyecto>();
  for (const e of marcados) {
    const rol = e.responsableRol as RolProyecto;
    const personas = roles[rol];
    if (!personas.length) { sin.add(rol); continue; }
    const nuevo = conRol(e.valorResponsable, personas);
    if (!mismaLista(e.valorResponsable, nuevo)) cambios.push({ elementoId: e.id, rol, personas: nuevo });
  }
  return { cambios, marcados: marcados.length, sinPersona: [...sin] };
}

/** El PM y el CKU de una iniciativa (sus columnas PM y CKU); un rol sin columna o sin valor queda sin personas. */
export function rolesDeIniciativa(k: Pick<ColumnasNuevaIni, "pm" | "cku">, e: Pick<Elemento, "valores">): PersonasPorRol {
  return personasPorRol({ pm: k.pm ? e.valores[k.pm.id] : null, cku: k.cku ? e.valores[k.cku.id] : null });
}
