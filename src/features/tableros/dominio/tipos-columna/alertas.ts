// Tipo "Alertas": lo que está mal en un elemento, calculado por la app con sus reglas (dominio/alertas.ts). No se guarda ni se edita (como una
// fórmula): el valor es la lista de avisos y la celda muestra un ⚠ que, al pulsarlo, los explica. Sin avisos, la celda queda vacía.
import { definirTipo } from "./tipo";

export const alertas = definirTipo<string[], Record<string, never>>({
  clave: "alertas",
  etiqueta: "Alertas",
  icono: "⚠",
  descripcion: "Avisos de lo que está mal en el elemento (CPM fuera del padre, fecha límite vencida…). Los calcula la app.",
  calculado: true,
  config: { defecto: {}, validar: () => ({}) },
  valor: {
    // Sin avisos = vacío.
    validar: (v) => {
      const l = Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && x.trim() !== "") : [];
      return l.length ? l : null;
    },
    texto: (v) => v.join(" · "),
    comparar: (a, b) => a.length - b.length,
  },
});
