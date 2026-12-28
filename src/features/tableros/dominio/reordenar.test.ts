import { describe, expect, it } from "vitest";
import { desplazamientoAutomatico, lineaAlSoltar, moverA, posicionAlSoltar, renumerar } from "./reordenar";

const l = (...ids: string[]) => ids.map((id, orden) => ({ id, orden }));
const ids = (xs: { id: string }[]) => xs.map((x) => x.id).join("");

describe("moverA", () => {
  it("mueve a la posición pedida", () => {
    expect(ids(moverA(l("a", "b", "c", "d"), "a", 2))).toBe("bcad");
    expect(ids(moverA(l("a", "b", "c", "d"), "d", 0))).toBe("dabc");
    expect(ids(moverA(l("a", "b", "c", "d"), "b", 1))).toBe("abcd");
  });
  it("fuera de rango va al extremo; un id que no está deja la lista igual", () => {
    expect(ids(moverA(l("a", "b", "c"), "a", 99))).toBe("bca");
    expect(ids(moverA(l("a", "b", "c"), "c", -5))).toBe("cab");
    expect(ids(moverA(l("a", "b", "c"), "c", Number.NaN))).toBe("cab");
    expect(ids(moverA(l("a", "b", "c"), "x", 0))).toBe("abc");
  });
});

describe("renumerar", () => {
  it("solo los que cambian, para quedar 0, 1, 2…", () => {
    expect(renumerar(moverA(l("a", "b", "c", "d"), "d", 1))).toEqual([{ id: "d", orden: 1 }, { id: "b", orden: 2 }, { id: "c", orden: 3 }]);
    // Empates (orden repetido) también se arreglan
    expect(renumerar([{ id: "a", orden: 0 }, { id: "b", orden: 0 }])).toEqual([{ id: "b", orden: 1 }]);
  });
});

describe("posición y línea al soltar", () => {
  // Cuatro filas de 20 px: 0–20, 20–40, 40–60, 60–80 (mitades 10, 30, 50, 70)
  const filas = [0, 20, 40, 60].map((top) => ({ top, bottom: top + 20 }));
  it("la fila cae según pase la mitad de la otra", () => {
    expect(posicionAlSoltar(filas, 5, 0)).toBe(0); // en su lugar
    expect(posicionAlSoltar(filas, 31, 0)).toBe(1); // pasó la mitad de la 2.ª
    expect(posicionAlSoltar(filas, 79, 0)).toBe(3); // al final
    expect(posicionAlSoltar(filas, -50, 3)).toBe(0); // arriba de todo
    expect(posicionAlSoltar(filas, 45, 3)).toBe(2); // la última, entre la 2.ª y la 3.ª
  });
  it("la línea va en el borde de la fila que queda debajo (o abajo de la última); en su lugar no hay línea", () => {
    expect(lineaAlSoltar(filas, 0, 0)).toBeNull();
    expect(lineaAlSoltar(filas, 0, 1)).toBe(40); // la 1.ª entre las otras (2.ª, 3.ª, 4.ª) en la posición 1 = antes de la 3.ª fila
    expect(lineaAlSoltar(filas, 0, 3)).toBe(80);
    expect(lineaAlSoltar(filas, 3, 0)).toBe(0);
    expect(lineaAlSoltar([{ top: 0, bottom: 20 }], 0, 1)).toBeNull();
  });
});

describe("desplazamiento automático", () => {
  it("cerca de los bordes, más rápido cuanto más cerca; en medio, nada", () => {
    expect(desplazamientoAutomatico(400, 800)).toBe(0);
    expect(desplazamientoAutomatico(0, 800)).toBe(-18);
    expect(desplazamientoAutomatico(30, 800)).toBe(-9);
    expect(desplazamientoAutomatico(800, 800)).toBe(18);
    expect(desplazamientoAutomatico(-100, 800)).toBe(-18);
  });
});
