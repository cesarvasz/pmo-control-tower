import { describe, expect, it } from "vitest";
import {
  arranqueDelSiguiente, esWorkingOnIt, estuvoEnWorkingOnIt, mensajeSinWorkingOnIt, pasaAHecho, pideHaberTrabajado, siguienteHermano, sinEmpezar,
} from "./reglas-status";
import type { Columna, Elemento } from "./tablero";

const col = (id: string, nivel: "item" | "sub", tipo: string, rol: string | null, config: unknown = {}): Columna =>
  ({ id, nivel, titulo: id, tipo, rol, config, orden: 0, ancho: null, oculta: false } as Columna);
// Como en los tableros que vinieron de Monday: «Future steps» también es «en curso».
const statusMonday = col("st", "item", "status", "status", {
  etiquetas: [
    { id: "7", texto: "Future steps", color: "#579bfc", categoria: "en_curso" },
    { id: "0", texto: "Working on it", color: "#fdab3d", categoria: "en_curso" },
    { id: "3", texto: "Req approval", color: "#ff6d3b", categoria: "en_curso" },
    { id: "1", texto: "Done", color: "#00c875", categoria: "hecho" },
    { id: "2", texto: "Stuck", color: "#df2f4a", categoria: "atascado" },
  ],
});
// Como en las plantillas de la app.
const statusApp = col("ss", "sub", "status", "status", {
  etiquetas: [
    { id: "1", texto: "Working On It", color: "#fdab3d", categoria: "en_curso" },
    { id: "2", texto: "Stuck", color: "#e2445c", categoria: "atascado" },
    { id: "3", texto: "Done", color: "#00c875", categoria: "hecho" },
    { id: "4", texto: "On Hold", color: "#3fe7fd", categoria: "pausa" },
    { id: "5", texto: "Future Steps", color: "#2149e8", categoria: "sin_iniciar" },
  ],
});
const columnas = [statusMonday, statusApp];
const proyecto = { categoria: "proyecto" };

const el = (id: string, orden: number, valores: Record<string, unknown> = {}, parentId: string | null = null, grupoId: string | null = "g1"): Elemento =>
  ({ id, grupoId: parentId ? null : grupoId, parentId, nombre: id, orden, valores, responsables: [], mondayItemId: null, actualizadoAt: "" });

describe("etiquetas", () => {
  it("«Working on it» por el texto, en cualquiera de sus formas", () => {
    expect(esWorkingOnIt({ texto: "Working on it" })).toBe(true);
    expect(esWorkingOnIt({ texto: "Working On It" })).toBe(true);
    expect(esWorkingOnIt({ texto: "En curso" })).toBe(true);
    expect(esWorkingOnIt({ texto: "Future steps" })).toBe(false);
    expect(esWorkingOnIt(undefined)).toBe(false);
  });
  it("sin empezar: vacío, «sin iniciar» o Future Steps (aunque sea «en curso»)", () => {
    expect(sinEmpezar(undefined)).toBe(true);
    expect(sinEmpezar({ texto: "Future steps", categoria: "en_curso" })).toBe(true);
    expect(sinEmpezar({ texto: "Future Steps", categoria: "sin_iniciar" })).toBe(true);
    expect(sinEmpezar({ texto: "Req approval", categoria: "en_curso" })).toBe(false);
    expect(sinEmpezar({ texto: "Stuck", categoria: "atascado" })).toBe(false);
    expect(sinEmpezar({ texto: "On Hold", categoria: "pausa" })).toBe(false);
  });
});

describe("Done solo después de Working on it", () => {
  it("pasaAHecho: solo cuando entra a «hecho»", () => {
    expect(pasaAHecho(statusMonday, "0", "1")).toBe(true);
    expect(pasaAHecho(statusMonday, undefined, "1")).toBe(true);
    expect(pasaAHecho(statusMonday, "1", "1")).toBe(false);
    expect(pasaAHecho(statusMonday, "1", "0")).toBe(false);
    expect(pasaAHecho(col("x", "item", "dropdown", null), "0", "1")).toBe(false);
  });
  it("desde Working on it se puede sin mirar el historial", () => {
    expect(pideHaberTrabajado(proyecto, statusMonday, "0", "1")).toBe(false);
    expect(pideHaberTrabajado(proyecto, statusApp, "1", "3")).toBe(false);
  });
  it("desde otro Status (o vacío) hay que mirar si alguna vez estuvo en Working on it", () => {
    expect(pideHaberTrabajado(proyecto, statusMonday, "7", "1")).toBe(true);
    expect(pideHaberTrabajado(proyecto, statusMonday, "2", "1")).toBe(true);
    expect(pideHaberTrabajado(proyecto, statusApp, undefined, "3")).toBe(true);
    expect(estuvoEnWorkingOnIt(statusMonday, ["7", "0", "2"])).toBe(true); // Working on it → Stuck → Done
    expect(estuvoEnWorkingOnIt(statusMonday, ["7", "3", null])).toBe(false);
  });
  it("solo en tableros de proyecto con la etiqueta Working on it", () => {
    expect(pideHaberTrabajado({ categoria: "pml" }, statusMonday, "7", "1")).toBe(false);
    const sinWorking = col("x", "item", "status", "status", { etiquetas: [{ id: "1", texto: "Nuevo", categoria: "sin_iniciar" }, { id: "2", texto: "Listo", categoria: "hecho" }] });
    expect(pideHaberTrabajado(proyecto, sinWorking, "1", "2")).toBe(false);
  });
  it("el aviso usa los textos de las etiquetas del tablero", () => {
    expect(mensajeSinWorkingOnIt(statusApp, "Diseño", "3")).toBe("No se puede poner «Done» a «Diseño»: primero tiene que pasar por «Working On It».");
  });
});

describe("al poner Done arranca el siguiente", () => {
  const a = el("a", 0, { st: "0" }), b = el("b", 1, { st: "7" }), c = el("c", 2), otroGrupo = el("x", 3, {}, null, "g2");
  const s1 = el("s1", 0, { ss: "1" }, "a"), s2 = el("s2", 1, { ss: "5" }, "a"), s3 = el("s3", 2, {}, "b");
  const todos = [c, otroGrupo, b, a, s3, s2, s1];

  it("el siguiente es el de su grupo (items) o de su entregable (subitems), en orden", () => {
    expect(siguienteHermano(todos, a)?.id).toBe("b");
    expect(siguienteHermano(todos, c)).toBeNull(); // el último de su grupo: no cruza de fase
    expect(siguienteHermano(todos, s1)?.id).toBe("s2");
    expect(siguienteHermano(todos, s2)).toBeNull(); // el último de su entregable
  });
  it("pasa a Working on it si no había empezado (Future Steps o vacío)", () => {
    expect(arranqueDelSiguiente(proyecto, columnas, todos, a)).toMatchObject({ elemento: { id: "b" }, columna: { id: "st" }, valor: "0" });
    expect(arranqueDelSiguiente(proyecto, columnas, todos, b)).toMatchObject({ elemento: { id: "c" }, valor: "0" });
    expect(arranqueDelSiguiente(proyecto, columnas, todos, s1)).toMatchObject({ elemento: { id: "s2" }, columna: { id: "ss" }, valor: "1" });
  });
  it("si el siguiente ya empezó, no se toca", () => {
    const enCurso = [a, el("b", 1, { st: "3" })];
    expect(arranqueDelSiguiente(proyecto, columnas, enCurso, a)).toBeNull();
    expect(arranqueDelSiguiente(proyecto, columnas, [a, el("b", 1, { st: "2" })], a)).toBeNull();
    expect(arranqueDelSiguiente(proyecto, columnas, [a, el("b", 1, { st: "1" })], a)).toBeNull();
  });
  it("fuera de los tableros de proyecto no hace nada", () => {
    expect(arranqueDelSiguiente({ categoria: "pml" }, columnas, todos, a)).toBeNull();
  });
});
