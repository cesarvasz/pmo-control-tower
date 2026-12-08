import { describe, it, expect } from "vitest";
import { ALTO_UTIL_PX, ESCALA_MINIMA, escalaUnaPagina } from "./reunionImpresion";

describe("escalaUnaPagina", () => {
  it("si la hoja ya cabe, no se reduce", () => {
    expect(escalaUnaPagina(500)).toBe(1);
    expect(escalaUnaPagina(ALTO_UTIL_PX - 12)).toBe(1);
  });

  it("si es más alta, el factor la hace caber en el alto útil", () => {
    const util = ALTO_UTIL_PX - 12;
    const e = escalaUnaPagina(2 * util);
    expect(e).toBeCloseTo(0.5, 2);
    expect(2 * util * e).toBeLessThanOrEqual(util);
  });

  it("nunca baja del mínimo legible", () => {
    expect(escalaUnaPagina(100_000)).toBe(ESCALA_MINIMA);
  });

  it("datos raros no rompen: alto 0 o NaN → 1", () => {
    expect(escalaUnaPagina(0)).toBe(1);
    expect(escalaUnaPagina(NaN)).toBe(1);
  });

  it("el alto útil de un A4 vertical con 8 mm de margen es ~1062 px", () => {
    expect(ALTO_UTIL_PX).toBe(1062);
  });
});
