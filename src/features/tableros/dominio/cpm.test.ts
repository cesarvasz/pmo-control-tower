import { describe, expect, it } from "vitest";
import { esFechaIso, fechaInicioValida } from "./cpm";

describe("fechas del CPM", () => {
  it("las fechas ISO se validan de verdad", () => {
    expect(esFechaIso("2026-02-28")).toBe(true);
    expect(esFechaIso("2026-02-30")).toBe(false);
    expect(esFechaIso("26-02-01")).toBe(false);
    expect(esFechaIso(20260228)).toBe(false);
  });

  it("la fecha de inicio del proyecto: fecha real dentro de 2020–2040", () => {
    expect(fechaInicioValida("2027-01-04")).toBe(true);
    expect(fechaInicioValida("2020-01-01")).toBe(true);
    expect(fechaInicioValida("2040-12-31")).toBe(true);
    expect(fechaInicioValida("2019-12-31")).toBe(false);
    expect(fechaInicioValida("2041-01-01")).toBe(false);
    expect(fechaInicioValida("2027-02-30")).toBe(false);
    expect(fechaInicioValida(null)).toBe(false);
  });
});
