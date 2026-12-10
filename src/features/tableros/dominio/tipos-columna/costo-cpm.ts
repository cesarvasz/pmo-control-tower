// Tipo "Costo por CPM": lo calcula la app (no se guarda ni se edita). Dos modos:
//   · "plan": horas por día × días hábiles del CPM × costo por hora del rol del Responsable (el costo planeado, no se mueve).
//   · "real": lo mismo pero hasta la fecha que rige: Fecha Done › Nueva fecha límite › fin del CPM. Sale en rojo si pasa del plan.
// Ver dominio/costo-cronograma.ts.
import { definirTipo, esObjeto } from "./tipo";
import { numero, type ConfigNumero } from "./numero";

export interface ConfigCostoCpm extends ConfigNumero { modo: "plan" | "real" }

export const costoCpm = definirTipo<number, ConfigCostoCpm>({
  clave: "costo_cpm",
  etiqueta: "Costo por CPM",
  icono: "$",
  descripcion: "Horas por día × días hábiles × costo por hora del rol. «Plan» usa el CPM; «Con fechas reales» usa Fecha Done o Nueva fecha límite.",
  calculado: true,
  config: {
    defecto: { decimales: 2, unidad: "$", unidadAntes: true, modo: "real" },
    validar: (c) => ({ ...numero.config.validar(c), modo: esObjeto(c) && c.modo === "plan" ? "plan" : "real" }),
  },
  valor: {
    validar: (v) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : null),
    texto: (v, c) => numero.valor.texto(v, c),
    comparar: (a, b) => a - b,
  },
});
