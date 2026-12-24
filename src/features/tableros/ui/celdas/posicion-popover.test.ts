import { describe, expect, it } from "vitest";
import { posicionPopover } from "./posicion-popover";

const ventana = { ancho: 1280, alto: 700 };
const celda = (top: number) => ({ top, bottom: top + 30, left: 100 });

describe("posicionPopover", () => {
  it("abajo de la celda si cabe", () => {
    expect(posicionPopover(celda(100), 470, 304, ventana)).toEqual({ top: 134, left: 100, maxHeight: 684 });
  });

  it("arriba si abajo no cabe pero arriba sí", () => {
    // celda en 600: abajo no caben 470; arriba: 600 - 4 - 470 = 126
    expect(posicionPopover(celda(600), 470, 304, ventana).top).toBe(126);
  });

  it("si no cabe ni abajo ni arriba, queda entero pegado al borde de abajo (el botón Listo se ve)", () => {
    // celda en 300: abajo 334 + 470 > 692; arriba 300 - 4 - 470 < 8 → 700 - 8 - 470 = 222
    const p = posicionPopover(celda(300), 470, 304, ventana);
    expect(p.top).toBe(222);
    expect(p.top + 470).toBeLessThanOrEqual(ventana.alto - 8);
  });

  it("más alto que la ventana: arriba del todo y con su alto limitado (scroll propio)", () => {
    const p = posicionPopover(celda(200), 900, 304, ventana);
    expect(p).toMatchObject({ top: 8, maxHeight: 684 });
  });

  it("no se sale por la derecha ni por la izquierda", () => {
    expect(posicionPopover({ top: 100, bottom: 130, left: 1200 }, 300, 304, ventana).left).toBe(1280 - 304 - 8);
    expect(posicionPopover({ top: 100, bottom: 130, left: -20 }, 300, 304, ventana).left).toBe(8);
  });
});
