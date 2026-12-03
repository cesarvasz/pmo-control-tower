// Tipo "ID automático": un número consecutivo con prefijo ("IN-127", "PML-31", "PM-003-027"). Lo pone la
// app al crear el elemento (siguiente número del tablero); no se edita. Es el "Item ID" de Monday, que
// Iniciativas y PML usan como identificador, y el «ID» de los entregables de un proyecto (ver id-elemento.ts).
import { definirTipo, esObjeto } from "./tipo";

export interface ConfigAutonumero {
  prefijo: string;
  /** Dígitos fijos del número, con ceros a la izquierda (3 → «007»); 0 = sin relleno. */
  digitos?: number;
}

/** El mayor número que ya existe (el final numérico de cada valor). */
function mayorNumero(existentes: unknown[]): number {
  return existentes.reduce<number>((m, v) => {
    const n = typeof v === "string" ? Number(v.match(/(\d+)\s*$/)?.[1] ?? NaN) : NaN;
    return Number.isFinite(n) && n > m ? n : m;
  }, 0);
}

/** El valor de un número con el formato de la columna: prefijo + número (con ceros si lleva dígitos). */
export function formatoAutonumero(c: ConfigAutonumero, n: number): string {
  return `${c.prefijo}${c.digitos ? String(n).padStart(c.digitos, "0") : n}`;
}

/** Siguiente valor: prefijo + (el mayor número que ya existe + 1). */
export function siguienteAutonumero(c: ConfigAutonumero, existentes: unknown[]): string {
  return formatoAutonumero(c, mayorNumero(existentes) + 1);
}

/** "IN-127" → "IN-" (para importar). */
export function prefijoDe(valor: string): string {
  return valor.replace(/\d+\s*$/, "");
}

export const autonumero = definirTipo<string, ConfigAutonumero>({
  clave: "autonumero",
  etiqueta: "ID automático",
  icono: "№",
  descripcion: "Número consecutivo con prefijo (IN-127). Lo pone la app al crear el elemento.",
  automatico: true,
  config: {
    defecto: { prefijo: "" },
    validar: (c) => {
      const prefijo = esObjeto(c) && typeof c.prefijo === "string" ? c.prefijo.slice(0, 12) : "";
      const d = esObjeto(c) && typeof c.digitos === "number" && Number.isInteger(c.digitos) ? Math.min(6, Math.max(0, c.digitos)) : 0;
      return d ? { prefijo, digitos: d } : { prefijo };
    },
  },
  valor: {
    validar: (v) => (typeof v === "string" && v.trim() ? v.trim().slice(0, 40) : typeof v === "number" ? String(v) : null),
    texto: (v) => v,
    comparar: (a, b) => a.localeCompare(b, "es", { numeric: true }),
    desdeMonday: (t) => (t ?? "").trim() || null,
  },
});
