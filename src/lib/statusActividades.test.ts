import { describe, it, expect } from "vitest";
import { actividadesComoFases, estadoActividad, estadoCpm, tieneAcordeon } from "./statusActividades";
import type { ProjItem, ProjSubitem } from "@/types";

const d = (s: string) => new Date(`${s}T00:00:00`);
const NOW = d("2026-11-05").getTime();
const sub = (o: Partial<ProjSubitem>) => ({ id: "s", name: "Act", status: "Working on it", deadline: null, startDate: null, ...o }) as ProjSubitem;

describe("estadoActividad", () => {
  it("el status del tablero: Done → Completada; Stuck → Atrasada; Working on it → En curso; Future Steps → A futuro", () => {
    expect(estadoActividad(sub({ status: "Done", deadline: d("2026-01-01") }), NOW).state).toBe("Completada");
    expect(estadoActividad(sub({ status: "Stuck" }), NOW).state).toBe("Atrasada");
    expect(estadoActividad(sub({ status: "Working on it", deadline: d("2026-12-01") }), NOW)).toEqual({ status: "current", state: "En curso" });
    expect(estadoActividad(sub({ status: "Future Steps", deadline: d("2026-12-01") }), NOW).state).toBe("A futuro");
  });
  it("vencida (límite antes de hoy, sin cerrar): su status, en rojo y «· vencida»; el día del límite todavía no", () => {
    expect(estadoActividad(sub({ status: "Working on it", deadline: d("2026-10-01") }), NOW)).toEqual({ status: "late", state: "En curso · vencida" });
    expect(estadoActividad(sub({ status: "Future Steps", deadline: d("2026-11-04") }), NOW)).toEqual({ status: "late", state: "A futuro · vencida" });
    expect(estadoActividad(sub({ status: "Working on it", deadline: d("2026-11-05") }), NOW + 15 * 3600e3).state).toBe("En curso");
  });
});

describe("estadoCpm (coincide con el tablero)", () => {
  it("no distingue mayúsculas: «Working On It» de las plantillas de la app es En curso", () => {
    expect(estadoCpm("Working On It", null, NOW)).toEqual({ status: "current", state: "En curso" });
    expect(estadoCpm("future steps", null, NOW)).toEqual({ status: "future", state: "A futuro" });
    expect(estadoCpm("", null, NOW).state).toBe("A futuro");
  });
  it("fuera de medición y otras etiquetas: su texto, en gris, aunque estén vencidas", () => {
    expect(estadoCpm("On Hold", d("2026-01-01"), NOW)).toEqual({ status: "pending", state: "On Hold" });
    expect(estadoCpm("No Viable", d("2026-01-01"), NOW)).toEqual({ status: "pending", state: "No Viable" });
    expect(estadoCpm("En revisión", null, NOW)).toEqual({ status: "pending", state: "En revisión" });
  });
});

describe("actividadesComoFases", () => {
  it("barra con inicio y límite, rombo con solo límite, sin fechas solo nombre y estado", () => {
    const item = { subitems: [
      sub({ id: "a", startDate: d("2026-11-01"), deadline: d("2026-12-01") }),
      sub({ id: "b", deadline: d("2026-12-01") }),
      sub({ id: "c" }),
    ] } as unknown as ProjItem;
    const [a, b, c] = actividadesComoFases(item, NOW);
    expect(a).toMatchObject({ indent: 2, start: "2026-11-01", due: "2026-12-01" });
    expect(b).toMatchObject({ milestone: "2026-12-01" });
    expect(c.start).toBeUndefined(); expect(c.milestone).toBeUndefined();
    expect(actividadesComoFases(undefined, NOW)).toEqual([]);
  });
});

describe("tieneAcordeon", () => {
  it("los hitos no llevan acordeón", () => {
    for (const n of ["HITO Go Live", "hito: cierre", "  Hito 3", "HITO"]) expect(tieneAcordeon(n)).toBe(false);
  });
  it("los que empiezan con E, y los demás, sí", () => {
    for (const n of ["E1 Entrega de planos", "E-02 Pruebas", "Desarrollo", "Hitos de cierre", "Entrega"]) expect(tieneAcordeon(n)).toBe(true);
  });
});
