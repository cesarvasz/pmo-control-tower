import { describe, it, expect } from "vitest";
import type { ReqItem } from "@/types";
import { avanceRoi, evmDelEquipo, evmQueAfectan, META_CONFIRMACION_ROI_ANUAL, metaRoiALaFecha, tonoAvanceRoi, type EvmEquipoInput } from "./controlTower";

describe("Desglose de la nota EVM del equipo (qué le resta)", () => {
  const pml = (id: string, vem: number, o: Partial<ReqItem> = {}) =>
    ({ id, name: `PML ${id}`, grupo: "Desarrollo", pm: "Luis", estado: "EN TIEMPO", vem, phases: [], ...o }) as ReqItem;
  const base: EvmEquipoInput = { ini: [], req: [], proj: [], projBoards: [], projItemBaselines: {}, calMap: new Map(), clases: {} };
  const suma = (xs: { resta: number }[]) => xs.reduce((s, x) => s + x.resta, 0);

  it("una sola clase: cada PML resta lo que le falta para el 100 % repartido entre los de su clase; la suma = 100 − nota", () => {
    const input = { ...base, req: [pml("R1", 0.8), pml("R2", 1), pml("R3", 0.9), pml("R4", 0.5, { grupo: "Cerrados" })] };
    const out = evmQueAfectan(input);
    expect(out.map((x) => x.id)).toEqual(["R1", "R3"]); // el de 100 % no resta; el cerrado no cuenta
    expect(out[0]).toMatchObject({ tipo: "PML", nombre: "PML R1", pm: "Luis", fuente: "C", nota: 80, estado: "off-track" });
    expect(out[0].resta).toBeCloseTo(20 / 3, 6);
    expect(out[1]).toMatchObject({ nota: 90, estado: "in-risk" });
    expect(out[1].resta).toBeCloseTo(10 / 3, 6);
    expect(suma(out)).toBeCloseTo((1 - evmDelEquipo(input).teamVem!) * 100, 6);
  });

  it("con Clase A y C presentes, sus pesos (35 / 25) se reparten entre las dos", () => {
    const input = { ...base, req: [pml("R1", 0.8), pml("R2", 0.9)], clases: { R1: { clase: "A" as const, by: "", at: "" } } };
    const out = evmQueAfectan(input);
    expect(out.find((x) => x.id === "R1")).toMatchObject({ fuente: "A" });
    expect(out.find((x) => x.id === "R1")!.resta).toBeCloseTo((0.35 / 0.6) * 20, 6);
    expect(out.find((x) => x.id === "R2")!.resta).toBeCloseTo((0.25 / 0.6) * 10, 6);
    expect(suma(out)).toBeCloseTo((1 - evmDelEquipo(input).teamVem!) * 100, 6);
  });

  it("sin nada que medir, no hay desglose", () => {
    expect(evmQueAfectan(base)).toEqual([]);
  });
});

describe("Confirmación (ROI) del portafolio — tarjeta Pipeline", () => {
  it("meta a la fecha = anual ÷ 12 × meses COMPLETOS (el mes en curso no cuenta)", () => {
    expect(META_CONFIRMACION_ROI_ANUAL).toBe(250_000);
    expect(metaRoiALaFecha(new Date(2026, 0, 20))).toEqual({ meses: 0, meta: 0 });
    expect(metaRoiALaFecha(new Date(2026, 9, 15))).toEqual({ meses: 9, meta: 187_500 });
    const nov = metaRoiALaFecha(new Date(2026, 10, 30));
    expect(nov.meses).toBe(10);
    expect(Math.round(nov.meta * 100)).toBe(20_833_333); // $208,333.33
  });

  it("avance contra la meta; sin meta todavía (enero): 2 si ya hay algo confirmado, 0 si no", () => {
    expect(avanceRoi(104_166.5, 208_333)).toBeCloseTo(0.5, 6);
    expect(avanceRoi(5_000, 0)).toBe(2);
    expect(avanceRoi(0, 0)).toBe(0);
  });

  it("semáforo: rojo < 25 %, amarillo 25–60 %, verde 60–100 %, rojo > 100 %", () => {
    expect(tonoAvanceRoi(0.2)).toBe("bad");
    expect(tonoAvanceRoi(0.25)).toBe("warn");
    expect(tonoAvanceRoi(0.59)).toBe("warn");
    expect(tonoAvanceRoi(0.6)).toBe("ok");
    expect(tonoAvanceRoi(1)).toBe("ok");
    expect(tonoAvanceRoi(1.01)).toBe("bad");
  });
});
