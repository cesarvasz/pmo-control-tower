import { describe, expect, it } from "vitest";
import { ENLACE_PML, enlaceIniciativasDePm } from "./enlacesTableros";

describe("enlaces a Tableros", () => {
  it("Iniciativas con el PM elegido (codificado) y el tablero del PML", () => {
    expect(enlaceIniciativasDePm("Ana Pérez")).toBe("/tableros?pestana=iniciativas&pm=Ana%20P%C3%A9rez");
    expect(ENLACE_PML).toBe("/tableros?pml=1");
  });
});
