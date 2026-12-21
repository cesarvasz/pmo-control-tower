import { describe, expect, it } from "vitest";
import { esFechaIso } from "./cpm";

describe("fechas del CPM", () => {
  it("las fechas ISO se validan de verdad", () => {
    expect(esFechaIso("2026-02-28")).toBe(true);
    expect(esFechaIso("2026-02-30")).toBe(false);
    expect(esFechaIso("26-02-01")).toBe(false);
    expect(esFechaIso(20260228)).toBe(false);
  });
});
