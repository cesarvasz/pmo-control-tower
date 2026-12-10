import { describe, expect, it } from "vitest";
import { validarDefinicion } from "./definicion";
import { admiteEntregable, columnaTipoSegunFase, eligioEntregable, errorPasos, limpiarPasos, MAX_PASOS, moverPaso, PASOS_ENTREGABLE_BASE, pasosDe } from "./pasos-entregable";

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

describe("eligioEntregable", () => {
  const lista = { rol: "tipo_elemento", tipo: "dropdown", config: { multiple: false, opciones: [{ id: "1", texto: "Hito" }, { id: "2", texto: "Entregable" }, { id: "3", texto: "Actividad" }] } };
  it("es verdadero al elegir la opción «Entregable» (id suelto o lista de ids)", () => {
    expect(eligioEntregable(lista, ["2"])).toBe(true);
    expect(eligioEntregable(lista, "2")).toBe(true);
  });
  it("es falso con otras opciones, sin valor o en otra columna", () => {
    expect(eligioEntregable(lista, ["1"])).toBe(false);
    expect(eligioEntregable(lista, null)).toBe(false);
    expect(eligioEntregable({ ...lista, rol: null }, ["2"])).toBe(false);
    expect(eligioEntregable({ ...lista, tipo: "texto" }, ["2"])).toBe(false);
  });
  it("también en un Status, sin importar mayúsculas", () => {
    const st = { rol: "tipo_elemento", tipo: "status", config: { etiquetas: [{ id: "7", texto: "ENTREGABLE", color: "#000000", categoria: "en_curso" }] } };
    expect(eligioEntregable(st, "7")).toBe(true);
  });
});

describe("Tipo según la fase (Entregable solo en Launch)", () => {
  const lista = { rol: "tipo_elemento", tipo: "dropdown", config: { multiple: false, opciones: [{ id: "1", texto: "Hito" }, { id: "2", texto: "Entregable" }, { id: "3", texto: "Actividad" }] } };
  const textos = (c: { config: unknown }) => (c.config as { opciones: { texto: string }[] }).opciones.map((o) => o.texto);

  it("solo Launch (L) o un grupo sin fase admiten «Entregable»", () => {
    expect(admiteEntregable("L")).toBe(true);
    expect(admiteEntregable(null)).toBe(true);
    for (const f of ["V", "A", "O", "R"]) expect(admiteEntregable(f)).toBe(false);
  });
  it("en Launch salen las 3 opciones; en las demás fases solo Hito y Actividad", () => {
    expect(columnaTipoSegunFase(lista, "L", null)).toBe(lista);
    expect(textos(columnaTipoSegunFase(lista, "O", null))).toEqual(["Hito", "Actividad"]);
    expect(textos(columnaTipoSegunFase(lista, "V", ["1"]))).toEqual(["Hito", "Actividad"]);
  });
  it("si el elemento ya es «Entregable» fuera de Launch, la opción se sigue viendo (para poder cambiarla)", () => {
    expect(textos(columnaTipoSegunFase(lista, "O", ["2"]))).toEqual(["Hito", "Entregable", "Actividad"]);
  });
  it("no toca otras columnas ni la configuración original", () => {
    const otra = { ...lista, rol: null };
    expect(columnaTipoSegunFase(otra, "O", null)).toBe(otra);
    columnaTipoSegunFase(lista, "O", null);
    expect(textos(lista)).toHaveLength(3);
  });
  it("también con la columna Tipo como Status (etiquetas)", () => {
    const status = { rol: "tipo_elemento", tipo: "status", config: { etiquetas: [{ id: "a", texto: "Entregable" }, { id: "b", texto: "Hito" }] } };
    expect((columnaTipoSegunFase(status, "A", "b").config as { etiquetas: { texto: string }[] }).etiquetas.map((e) => e.texto)).toEqual(["Hito"]);
  });
});
