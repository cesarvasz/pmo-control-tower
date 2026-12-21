import { describe, expect, it } from "vitest";
import { etiquetaPorTexto } from "./metricas";

const config = {
  etiquetas: [
    { id: "a", texto: "Done", color: "#00c875", categoria: "hecho" },
    { id: "b", texto: "Working on it", color: "#fdab3d", categoria: "en_curso" },
    { id: "c", texto: "Bloqueado", color: "#e2445c", categoria: "atascado" },
  ],
};

describe("etiquetaPorTexto (status que manda /proyectos → etiqueta del tablero)", () => {
  it("por su texto, sin importar mayúsculas ni espacios", () => {
    expect(etiquetaPorTexto(config, "done")).toBe("a");
    expect(etiquetaPorTexto(config, " Working on it ")).toBe("b");
  });

  it("una etiqueta propia de la app se reconoce por el texto que ven las métricas", () => {
    expect(etiquetaPorTexto(config, "Stuck")).toBe("c");
    expect(etiquetaPorTexto(config, "Bloqueado")).toBe("c");
  });

  it("un texto que el tablero no tiene → null", () => {
    expect(etiquetaPorTexto(config, "On Hold")).toBeNull();
  });
});
