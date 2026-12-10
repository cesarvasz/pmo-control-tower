// Tipo "Horas plan": las calcula la app = horas por día (columna con rol «Horas por día») × días hábiles del CPM. No se guarda ni se
// edita. En un item con subelementos es la suma de las de ellos. Ver dominio/costo-cronograma.ts.
import { definirTipo } from "./tipo";
import { numero, type ConfigNumero } from "./numero";

export const horasPlan = definirTipo<number, ConfigNumero>({
  clave: "horas_plan",
  etiqueta: "Horas plan (por CPM)",
  icono: "⏱",
  descripcion: "Horas por día × días hábiles del CPM. Lo calcula la app.",
  calculado: true,
  config: { defecto: { decimales: 1, unidad: "", unidadAntes: false }, validar: (c) => numero.config.validar(c) },
  valor: {
    validar: (v) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : null),
    texto: (v, c) => numero.valor.texto(v, c),
    comparar: (a, b) => a - b,
  },
});
