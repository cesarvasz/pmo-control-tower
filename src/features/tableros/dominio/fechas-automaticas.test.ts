import { describe, expect, it } from "vitest";
import { columnaFechaAutomatica } from "./fechas-automaticas";
import type { Columna } from "./tablero";

const col = (id: string, nivel: "item" | "sub", tipo: string, rol: string | null, config: unknown = {}): Columna =>
  ({ id, nivel, titulo: id, tipo, rol, config, orden: 0, ancho: null, oculta: false } as Columna);
const status = col("st", "item", "status", "status", {
  etiquetas: [
    { id: "1", texto: "Working", color: "#fa0", categoria: "en_curso" },
    { id: "3", texto: "Done", color: "#0c8", categoria: "hecho" },
    { id: "4", texto: "Stuck", color: "#e24", categoria: "atascado" },
  ],
});
const columnas = [
  status, col("ir", "item", "fecha", "inicio_real"), col("fd", "item", "fecha", "fin_real"), col("co", "item", "costo_cpm", "costo", { modo: "real" }),
  col("ir_s", "sub", "fecha", "inicio_real"),
];
const vacio = { parentId: null, valores: {} };

describe("columnaFechaAutomatica", () => {
  it("al pasar a «hecho» devuelve la Fecha Done si está vacía", () => {
    expect(columnaFechaAutomatica(columnas, vacio, status, "3")?.id).toBe("fd");
  });
  it("al pasar a «en curso» (Working on it) devuelve el Inicio real si está vacío", () => {
    expect(columnaFechaAutomatica(columnas, vacio, status, "1")?.id).toBe("ir");
  });
  it("en un subelemento usa las columnas del nivel sub", () => {
    expect(columnaFechaAutomatica(columnas, { parentId: "p", valores: {} }, status, "1")?.id).toBe("ir_s");
  });
  it("no pisa una fecha ya escrita ni actúa con otras categorías", () => {
    expect(columnaFechaAutomatica(columnas, { parentId: null, valores: { fd: "2026-01-01" } }, status, "3")).toBeNull();
    expect(columnaFechaAutomatica(columnas, { parentId: null, valores: { ir: "2026-01-01" } }, status, "1")).toBeNull();
    expect(columnaFechaAutomatica(columnas, vacio, status, "4")).toBeNull();
  });
  it("solo en tableros con Costo por CPM", () => {
    const sinCosto = columnas.filter((c) => c.tipo !== "costo_cpm");
    expect(columnaFechaAutomatica(sinCosto, vacio, status, "3")).toBeNull();
    expect(columnaFechaAutomatica(sinCosto, vacio, status, "1")).toBeNull();
  });
});
