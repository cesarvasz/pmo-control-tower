import { describe, expect, it } from "vitest";
import { validarDefinicion } from "./definicion";
import { errorPasos, limpiarPasos, MAX_PASOS, moverPaso, PASOS_ENTREGABLE_BASE, pasosDe } from "./pasos-entregable";

describe("pasos del entregable de desarrollo", () => {
  it("la lista base son los 6 pasos pedidos, en orden", () => {
    expect(PASOS_ENTREGABLE_BASE).toEqual([
      "Requerimiento terminado", "Análisis técnico (Fecha entrega Dev)", "Desarrollo por iteraciones +QA (1)",
      "UAT xCKU", "Transición a Mesa de Ayuda", "Salida en vivo",
    ]);
  });

  it("sin lista en la plantilla rige la base; con lista (aunque vacía) rige la de la plantilla", () => {
    expect(pasosDe(null)).toEqual([...PASOS_ENTREGABLE_BASE]);
    expect(pasosDe({})).toEqual([...PASOS_ENTREGABLE_BASE]);
    expect(pasosDe({ pasosEntregable: ["Solo uno"] })).toEqual(["Solo uno"]);
    expect(pasosDe({ pasosEntregable: [] })).toEqual([]);
    const copia = pasosDe({});
    copia.push("x");
    expect(PASOS_ENTREGABLE_BASE).toHaveLength(6); // la base no se muta
  });

  it("limpia: recorta, quita vacíos y repetidos (sin importar mayúsculas) y respeta el tope", () => {
    expect(limpiarPasos(["  A  ", "", "a", "B", 3, null, "b  c", "b   c"])).toEqual(["A", "B", "b c"]);
    expect(limpiarPasos("no es lista")).toBeNull();
    expect(limpiarPasos(Array.from({ length: 50 }, (_, i) => `Paso ${i}`))).toHaveLength(MAX_PASOS);
  });

  it("mueve un paso arriba o abajo y no se sale de la lista", () => {
    const l = ["a", "b", "c"];
    expect(moverPaso(l, 1, -1)).toEqual(["b", "a", "c"]);
    expect(moverPaso(l, 1, 1)).toEqual(["a", "c", "b"]);
    expect(moverPaso(l, 0, -1)).toBe(l);
    expect(moverPaso(l, 2, 1)).toBe(l);
    expect(l).toEqual(["a", "b", "c"]);
  });

  it("detecta vacíos y repetidos al editar", () => {
    expect(errorPasos(["a", "b"])).toBeNull();
    expect(errorPasos(["a", " "])).toMatch(/vacío/);
    expect(errorPasos(["a", "A"])).toMatch(/repetidos/);
  });

  it("la definición de una plantilla conserva sus pasos (limpios) y sin ellos no inventa la clave", () => {
    const base = { grupos: [{ clave: "g", titulo: "G" }] };
    expect(validarDefinicion({ ...base, pasosEntregable: ["x", "x", " y "] }).pasosEntregable).toEqual(["x", "y"]);
    expect(validarDefinicion({ ...base, pasosEntregable: [] }).pasosEntregable).toEqual([]);
    expect("pasosEntregable" in validarDefinicion(base)).toBe(false);
    expect("pasosEntregable" in validarDefinicion({ ...base, pasosEntregable: "mal" })).toBe(false);
  });
});
