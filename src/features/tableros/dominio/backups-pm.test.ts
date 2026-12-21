import { describe, expect, it } from "vitest";
import { puedeElegirBackups, textoBackups, validarBackups } from "./backups-pm";

const pms = [{ id: "dani", nombre: "Daniela Alvarez" }, { id: "luis", nombre: "Luis Aguilar" }, { id: "david", nombre: "David Guzmán" }];

describe("backup de PM", () => {
  it("un PM elige solo los suyos; un Admin, los de cualquier PM", () => {
    expect(puedeElegirBackups({ esAdmin: false, personaId: "dani" }, "dani", pms)).toBe(true);
    expect(puedeElegirBackups({ esAdmin: false, personaId: "dani" }, "luis", pms)).toBe(false);
    expect(puedeElegirBackups({ esAdmin: true, personaId: null }, "luis", pms)).toBe(true);
    expect(puedeElegirBackups({ esAdmin: true, personaId: null }, "otro", pms)).toBe(false); // no es PM
  });

  it("valida: solo otros PM, sin repetir y sin el PM mismo", () => {
    expect(validarBackups("dani", ["luis", "luis", " david ", "dani"], pms)).toEqual(["luis", "david"]);
    expect(validarBackups("dani", [], pms)).toEqual([]);
    expect(() => validarBackups("dani", ["cku1"], pms)).toThrow(/otro PM/);
    expect(() => validarBackups("dani", "luis", pms)).toThrow(/lista/);
  });

  it("texto del botón", () => {
    expect(textoBackups([], pms)).toBe("Sin backup");
    expect(textoBackups(["luis"], pms)).toBe("Backup: Luis Aguilar");
    expect(textoBackups(["luis", "david"], pms)).toBe("Backups: Luis, David");
  });
});
