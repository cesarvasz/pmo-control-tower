// Tipo "Costo por horas": lo calcula la app = horas del elemento (la columna con rol «Esfuerzo real», que se ingresa a mano) ×
// costo por hora del rol de su Responsable (Directorio → «Costo Hora»). No se guarda ni se edita (como una fórmula); sale vacío si
// falta una de las tres cosas (ver dominio/costo-horas.ts). Puede tener el rol «Costo»: así entra al EVM.
import { definirTipo } from "./tipo";
import { numero, type ConfigNumero } from "./numero";

export const costoHoras = definirTipo<number, ConfigNumero>({
  clave: "costo_horas",
  etiqueta: "Costo por horas",
  icono: "$",
  descripcion: "Horas (Esfuerzo real) × costo por hora del rol del Responsable, según el Directorio. Lo calcula la app.",
  calculado: true,
  config: {
    defecto: { decimales: 2, unidad: "$", unidadAntes: true },
    validar: (c) => numero.config.validar(c),
  },
  valor: {
    validar: (v) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : null),
    texto: (v, c) => numero.valor.texto(v, c),
    comparar: (a, b) => a - b,
  },
});
