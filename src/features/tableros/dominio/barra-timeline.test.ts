import { describe, expect, it } from "vitest";
import { barraTimeline, statusDe, textoRangoCorto, tiempoTranscurrido } from "./barra-timeline";
import type { Columna } from "./tablero";

const HOY = "2026-12-10";

describe("textoRangoCorto", () => {
  it("como Monday: mes y días", () => {
    expect(textoRangoCorto({ desde: "2026-10-26", hasta: "2026-10-27" }, HOY)).toBe("oct 26 - 27");
    expect(textoRangoCorto({ desde: "2026-12-29", hasta: "2026-12-29" }, HOY)).toBe("dic 29");
    expect(textoRangoCorto({ desde: "2026-11-29", hasta: "2026-12-02" }, HOY)).toBe("nov 29 - dic 2");
  });
  it("con el año si alguna fecha no es del año en curso", () => {
    expect(textoRangoCorto({ desde: "2026-12-29", hasta: "2027-01-02" }, HOY)).toBe("dic 29 '26 - ene 2 '27");
    expect(textoRangoCorto({ desde: "2027-01-04", hasta: "2027-01-08" }, HOY)).toBe("ene 4 - 8 '27");
    expect(textoRangoCorto({ desde: "2027-01-29", hasta: "2027-02-02" }, HOY)).toBe("ene 29 - feb 2 '27");
    expect(textoRangoCorto({ desde: "2027-03-01", hasta: "2027-03-01" }, HOY)).toBe("mar 1 '27");
  });
});

describe("tiempoTranscurrido", () => {
  const r = { desde: "2026-12-07", hasta: "2026-12-16" }; // 10 días corridos
  it("la parte del rango que ya pasó (hoy cuenta); 0 antes del inicio y 1 después del fin", () => {
    expect(tiempoTranscurrido(r, HOY)).toBe(0.4);
    expect(tiempoTranscurrido(r, "2026-12-07")).toBe(0.1);
    expect(tiempoTranscurrido(r, "2026-12-16")).toBe(1);
    expect(tiempoTranscurrido(r, "2026-12-01")).toBe(0);
    expect(tiempoTranscurrido(r, "2026-12-17")).toBe(1);
  });
});

describe("barraTimeline", () => {
  const r = { desde: "2026-12-07", hasta: "2026-12-16" };
  const working = { color: "#fdab3d", categoria: "en_curso" };
  const done = { color: "#00c875", categoria: "hecho" };
  const stuck = { color: "#e2445c", categoria: "atascado" };
  const future = { color: "#2149e8", categoria: "sin_iniciar" };
  it("Working On It: el progreso es el tiempo transcurrido, con el color del Status", () => {
    expect(barraTimeline(r, HOY, working)).toEqual({ progreso: 0.4, modo: "progreso", hecho: false, color: "#fdab3d", texto: "dic 7 - 16" });
    expect(barraTimeline(r, "2026-12-01", working)).toMatchObject({ progreso: 0, modo: "progreso" });
    expect(barraTimeline(r, "2026-12-20", working)).toMatchObject({ progreso: 1, modo: "progreso" });
  });
  it("otro Status: llena con su color, sin progreso; Done además va marcado como hecho", () => {
    expect(barraTimeline(r, HOY, done)).toMatchObject({ progreso: 1, modo: "lleno", hecho: true, color: "#00c875" });
    expect(barraTimeline(r, "2026-12-01", done)).toMatchObject({ progreso: 1, hecho: true });
    expect(barraTimeline(r, HOY, stuck)).toMatchObject({ progreso: 1, modo: "lleno", hecho: false, color: "#e2445c" });
    expect(barraTimeline(r, HOY, future)).toMatchObject({ progreso: 1, modo: "lleno", hecho: false, color: "#2149e8" });
  });
  it("sin Status: gris, sin relleno", () => {
    expect(barraTimeline(r, HOY, null)).toEqual({ progreso: 0, modo: "sin_status", hecho: false, color: null, texto: "dic 7 - 16" });
  });
});

describe("statusDe", () => {
  const estados = { etiquetas: [{ id: "1", texto: "Working on it", color: "#fdab3d", categoria: "en_curso" }, { id: "2", texto: "Done", color: "#00c875", categoria: "hecho" }] };
  const columnas = [
    { id: "si", nivel: "item", rol: "status", tipo: "status", config: estados },
    { id: "ss", nivel: "sub", rol: "status", tipo: "status", config: estados },
  ] as unknown as Columna[];
  it("la etiqueta del Status de su nivel", () => {
    expect(statusDe(columnas, { parentId: null, valores: { si: "2" } })).toMatchObject({ texto: "Done", categoria: "hecho", color: "#00c875" });
    expect(statusDe(columnas, { parentId: null, valores: { si: "1" } })).toMatchObject({ texto: "Working on it", categoria: "en_curso" });
    expect(statusDe(columnas, { parentId: "p", valores: { ss: "2" } })).toMatchObject({ categoria: "hecho" });
    expect(statusDe(columnas, { parentId: "p", valores: { si: "2" } })).toBeNull(); // el del item no cuenta para el sub
    expect(statusDe(columnas, { parentId: null, valores: { si: "9" } })).toBeNull(); // etiqueta que ya no existe
    expect(statusDe([], { parentId: null, valores: {} })).toBeNull();
  });
});
