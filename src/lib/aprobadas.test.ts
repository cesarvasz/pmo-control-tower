import { describe, expect, it } from "vitest";
import type { IniItem } from "@/types";
import { filasAprobadas, pasaFiltroAprobadas } from "./aprobadas";

const ini = (id: string, o: Partial<IniItem> = {}): IniItem => ({
  id, name: `Ini ${id}`, grupo: "", pm: "Luis Aguilar", status: "Aprobada", benefit: "", estado: "APROBADA", dias: null, limite: null, deadline: null, creacion: null, ...o,
});

describe("filasAprobadas", () => {
  it("solo las aprobadas (con o sin Clase)", () => {
    const filas = filasAprobadas([
      ini("IN-1"), ini("IN-2", { status: 'PM "B"', clase: "B" }), ini("IN-3", { status: "New", estado: "EN TIEMPO" }), ini("IN-4", { estado: "PLAN_FUTURO" }),
    ]);
    expect(filas.map((f) => f.id)).toEqual(["IN-1", "IN-2"]);
  });

  it("primero las que faltan por clasificar; en cada grupo, la más reciente arriba (por número del Ini ID)", () => {
    const filas = filasAprobadas([
      ini("IN-9", { clase: "A" }), ini("IN-100"), ini("IN-20", { clase: "C" }), ini("IN-30"), ini("IN-5"),
    ]);
    expect(filas.map((f) => f.id)).toEqual(["IN-100", "IN-30", "IN-5", "IN-20", "IN-9"]);
  });

  it("CKU y Sponsor vacíos si no vienen; la Clase sin asignar es null", () => {
    const [f] = filasAprobadas([ini("IN-1", { cku: "Ana", sponsor: "Beto" }), ]);
    expect(f).toMatchObject({ cku: "Ana", sponsor: "Beto", clase: null });
    expect(filasAprobadas([ini("IN-2")])[0]).toMatchObject({ cku: "", sponsor: "" });
  });
});

describe("pasaFiltroAprobadas", () => {
  it("por clasificar, todas o una Clase", () => {
    const sin = { clase: null }, a = { clase: "A" as const };
    expect(pasaFiltroAprobadas(sin, "sin-clase")).toBe(true);
    expect(pasaFiltroAprobadas(a, "sin-clase")).toBe(false);
    expect(pasaFiltroAprobadas(sin, "todas") && pasaFiltroAprobadas(a, "todas")).toBe(true);
    expect(pasaFiltroAprobadas(a, "A")).toBe(true);
    expect(pasaFiltroAprobadas(a, "B")).toBe(false);
    expect(pasaFiltroAprobadas(sin, "A")).toBe(false);
  });
});
