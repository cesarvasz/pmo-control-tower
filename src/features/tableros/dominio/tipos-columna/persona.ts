// Tipo "Persona": una o varias personas del directorio (tabla personas). Es la ÚNICA forma de
// ligar gente: reemplaza al "people" de Monday y a las relaciones con el Directorio RH.
// La columna con rol Responsable alimenta elementos.responsables ("solo lo mío").
import { definirTipo, esObjeto, listaUnica, partirTextoMonday } from "./tipo";

/** `rol` (opcional): solo se ofrecen en la lista las personas del directorio con ese rol (p. ej. "PM", "CKU"). Sin rol = todas. */
export interface ConfigPersona { multiple: boolean; rol?: string }

/** ¿Esta persona se ofrece en una columna con ese rol? El rol del directorio puede traer varios ("DEV, CKU"); se compara sin mayúsculas ni tildes. */
export function personaConRol(rolPersona: string | null | undefined, rolColumna: string | undefined): boolean {
  const quiero = clave(rolColumna ?? "");
  if (!quiero) return true;
  return (rolPersona ?? "").split(",").some((r) => clave(r) === quiero);
}
const clave = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").trim().toLowerCase();
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function validarValor(v: unknown, c: ConfigPersona): string[] | null {
  const ids = listaUnica(Array.isArray(v) ? v : [v]).filter((id) => UUID_RE.test(id)).map((id) => id.toLowerCase());
  const out = c.multiple ? ids : ids.slice(0, 1);
  return out.length ? out : null;
}

export const persona = definirTipo<string[], ConfigPersona>({
  clave: "persona",
  etiqueta: "Persona",
  icono: "👤",
  descripcion: "Una o varias personas del directorio.",
  config: {
    defecto: { multiple: true },
    validar: (c) => {
      const rol = esObjeto(c) && typeof c.rol === "string" ? c.rol.trim() : "";
      return { multiple: !(esObjeto(c) && c.multiple === false), ...(rol ? { rol } : {}) };
    },
  },
  valor: {
    validar: validarValor,
    texto: (v, _c, ctx) => v.map((id) => ctx?.nombrePersona?.(id) ?? "¿?").join(", "),
    comparar: (a, b) => a.join(",").localeCompare(b.join(",")),
    // Monday da los nombres ("Ana López, Luis Pérez"); se buscan en el directorio.
    desdeMonday: (t, c, ctx) => {
      const ids = partirTextoMonday(t).map((n) => ctx?.personaPorNombre?.(n)).filter((x): x is string => !!x);
      return validarValor(ids, c);
    },
  },
});
