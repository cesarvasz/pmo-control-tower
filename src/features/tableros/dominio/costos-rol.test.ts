import { describe, expect, it } from "vitest";
import { claveRol, filasCostosRol, validarCostoHora } from "./costos-rol";

describe("claveRol", () => {
  it("limpia espacios y rechaza vacíos", () => {
    expect(claveRol("  Project   Manager ")).toBe("Project Manager");
    expect(claveRol("   ")).toBeNull();
    expect(claveRol(null)).toBeNull();
    expect(claveRol("x".repeat(121))).toBeNull();
  });
});

describe("validarCostoHora", () => {
  it("acepta número, texto con coma o punto y redondea a 2 decimales", () => {
    expect(validarCostoHora(25)).toEqual({ costoHora: 25 });
    expect(validarCostoHora("12,5")).toEqual({ costoHora: 12.5 });
    expect(validarCostoHora("10.456")).toEqual({ costoHora: 10.46 });
    expect(validarCostoHora(0)).toEqual({ costoHora: 0 });
  });
  it("vacío quita el costo", () => {
    expect(validarCostoHora("")).toEqual({ costoHora: null });
    expect(validarCostoHora(null)).toEqual({ costoHora: null });
  });
  it("rechaza texto, negativos y exagerados", () => {
    expect(validarCostoHora("abc")).toHaveProperty("error");
    expect(validarCostoHora(-1)).toHaveProperty("error");
    expect(validarCostoHora(1e9)).toHaveProperty("error");
    expect(validarCostoHora(Infinity)).toHaveProperty("error");
  });
});

describe("filasCostosRol", () => {
  it("una fila por rol con sus personas activas y su costo; incluye roles con costo sin personas", () => {
    const filas = filasCostosRol(
      [
        { rol: "PM", activo: true }, { rol: "PM", activo: true }, { rol: "PM", activo: false },
        { rol: "CKU", activo: true }, { rol: null, activo: true }, { rol: "  ", activo: true },
      ],
      [{ rol: "PM", costoHora: 30 }, { rol: "Antiguo", costoHora: 10 }],
    );
    expect(filas).toEqual([
      { rol: "Antiguo", personas: 0, costoHora: 10 },
      { rol: "CKU", personas: 1, costoHora: null },
      { rol: "PM", personas: 2, costoHora: 30 },
    ]);
  });
  it("un rol con solo personas inactivas sigue apareciendo", () => {
    expect(filasCostosRol([{ rol: "QA", activo: false }], [])).toEqual([{ rol: "QA", personas: 0, costoHora: null }]);
  });
});
