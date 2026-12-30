import { describe, expect, it } from "vitest";
import { claveDeNombre, nombresCku, responsablesDe, rolDirectorioEsCku } from "./responsablesCku";

describe("rolDirectorioEsCku", () => {
  it("reconoce CKU solo o entre varios roles, sin importar mayúsculas", () => {
    expect(rolDirectorioEsCku("CKU")).toBe(true);
    expect(rolDirectorioEsCku("DEV, cku")).toBe(true);
    expect(rolDirectorioEsCku("PM")).toBe(false);
    expect(rolDirectorioEsCku("")).toBe(false);
    expect(rolDirectorioEsCku(undefined)).toBe(false);
  });
});

describe("nombresCku", () => {
  it("guarda la clave del nombre de los CKU del Directorio", () => {
    const ckus = nombresCku([
      { name: "Javier Juárez", rol: "CKU" },
      { name: "David Guzmán", rol: "PM" },
      { name: "Victoria Escobar", rol: "CKU, DEV" },
      { name: "Sin Rol" },
    ]);
    expect([...ckus].sort()).toEqual(["javier juarez", "victoria escobar"]);
  });
});

describe("responsablesDe", () => {
  const ckus = new Set([claveDeNombre("Javier Juárez")]);

  it("separa los nombres por coma y marca los CKU (sin importar tildes)", () => {
    expect(responsablesDe("Javier Juarez, David Guzmán", ckus)).toEqual([
      { nombre: "Javier Juarez", cku: true },
      { nombre: "David Guzmán", cku: false },
    ]);
  });

  it("sin repetir, sin vacíos ni personas que ya no existen («¿?»)", () => {
    expect(responsablesDe(" Ana  López ,, ana lopez, ¿? ", ckus)).toEqual([{ nombre: "Ana López", cku: false }]);
  });

  it("sin texto o sin lista de CKU", () => {
    expect(responsablesDe("", ckus)).toEqual([]);
    expect(responsablesDe(null)).toEqual([]);
    expect(responsablesDe("Javier Juárez")).toEqual([{ nombre: "Javier Juárez", cku: false }]);
  });
});
