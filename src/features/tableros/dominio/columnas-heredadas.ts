// Las columnas que lleva POR DEFECTO todo tablero creado desde una plantilla (pedido 2026-12-09). Lógica PURA.
//   Los subelementos llevan las MISMAS columnas que su item padre: responsable, status, fecha límite, plan…
//   (Hasta el 2026-12-10 también se agregaba una columna «Alertas» por nivel; ya no: las alertas salen en el botón general de arriba
//   del tablero, ver calculos.ts → `alertas`. Las columnas «Alertas» que ya existan siguen funcionando.)
//
// La plantilla guarda columnas de item y, aparte, las de subelemento (casi siempre ninguna). Esta función completa la definición: por cada
// columna de item que no tenga una de subelemento con el mismo nombre, agrega su copia a nivel `sub`. No toca lo que la plantilla ya define
// para los subelementos. Se aplica al CREAR el tablero y al «Actualizar a la plantilla», no a lo importado de Monday (que trae sus propias).
//   · «ID automático» (autonumero) no se copia: esa columna la crea la app sola por nivel, con un contador común (dominio/id-elemento.ts).
//   · El rol de la columna pasa a la copia solo si el nivel `sub` no lo tiene ya ocupado (un rol por nivel).
//   · Fórmulas y espejos de la copia apuntan a las copias de las columnas que citan; si citan una que no se copia, tampoco se copian ellos.

import type { ColumnaDef, DefinicionTablero } from "./definicion";
import { normalizar } from "./actualizar-desde-plantilla";

const SUFIJO = "~sub";
const REFERENCIA = /\{([^}#]+)(#[^}]*)?\}/g;

/** La definición completa de un tablero con plantilla: las columnas del padre en los subelementos. */
export function conColumnasPorDefecto(def: DefinicionTablero): DefinicionTablero {
  return conColumnasDelPadre(def);
}

export function conColumnasDelPadre(def: DefinicionTablero): DefinicionTablero {
  const subs = def.columnas.filter((c) => c.nivel === "sub");
  const titulosSub = new Set(subs.map((c) => normalizar(c.titulo)));
  const rolesSub = new Set(subs.map((c) => c.rol).filter((r): r is string => !!r));
  const claves = new Set(def.columnas.map((c) => c.clave));

  // Candidatas: columnas de item sin hermana del mismo nombre en subelementos y que no sean el ID automático.
  let candidatas = def.columnas.filter((c) => c.nivel === "item" && c.tipo !== "autonumero" && !titulosSub.has(normalizar(c.titulo)));
  // Fórmulas y espejos solo si todo lo que citan también se copia (se afina hasta que no cambie).
  for (let cambio = true; cambio;) {
    const copiables = new Set(candidatas.map((c) => c.clave));
    const siguientes = candidatas.filter((c) => citadas(c).every((r) => copiables.has(r)));
    cambio = siguientes.length !== candidatas.length;
    candidatas = siguientes;
  }
  if (!candidatas.length) return def;

  const claveCopia = new Map<string, string>(); // clave de la columna de item → clave de su copia
  for (const c of candidatas) { const k = nuevaClave(c.clave, claves); claves.add(k); claveCopia.set(c.clave, k); }
  const copias: ColumnaDef[] = candidatas.map((c) => {
    const rol = c.rol && !rolesSub.has(c.rol) ? c.rol : null;
    if (rol) rolesSub.add(rol);
    return { ...c, clave: claveCopia.get(c.clave)!, nivel: "sub", rol, config: configDeCopia(c, claveCopia) };
  });
  return { ...def, columnas: [...def.columnas, ...copias] };
}

function nuevaClave(base: string, usadas: Set<string>): string {
  let clave = `${base}${SUFIJO}`.slice(0, 64);
  for (let i = 2; usadas.has(clave); i++) clave = `${base}${SUFIJO}${i}`.slice(0, 64);
  return clave;
}

/** Claves de las columnas que cita una fórmula o muestra un espejo. */
function citadas(c: ColumnaDef): string[] {
  const cfg = (c.config ?? {}) as Record<string, unknown>;
  if (c.tipo === "formula" && typeof cfg.expresion === "string") return [...cfg.expresion.matchAll(REFERENCIA)].map((m) => m[1]);
  if (c.tipo === "espejo" && typeof cfg.columna === "string" && cfg.columna) return [cfg.columna];
  return [];
}

function configDeCopia(c: ColumnaDef, claveCopia: Map<string, string>): unknown {
  const cfg = c.config;
  if (typeof cfg !== "object" || cfg === null) return cfg;
  const o = { ...(cfg as Record<string, unknown>) };
  if (c.tipo === "formula" && typeof o.expresion === "string") {
    o.expresion = o.expresion.replace(REFERENCIA, (m: string, ref: string, parte = "") => (claveCopia.has(ref) ? `{${claveCopia.get(ref)}${parte}}` : m));
  }
  if (c.tipo === "espejo" && typeof o.columna === "string" && claveCopia.has(o.columna)) o.columna = claveCopia.get(o.columna);
  return o;
}
