import { describe, expect, it } from "vitest";
import {
  cpmAutomatico, diaHabilSiguiente, diasValidos, esDiaHabil, esFechaIso, finPorDias, planificarCronograma, primerDiaHabil, type NodoCronograma,
} from "./cronograma-auto";
import { diasHabiles } from "./costo-cronograma";

// 2026-01-05 es lunes. 2026-01-01 (jueves) es asueto.
describe("días hábiles", () => {
  it("el fin de semana no es hábil y el primer día hábil lo salta", () => {
    expect(esDiaHabil("2026-01-09")).toBe(true); // viernes
    expect(esDiaHabil("2026-01-10")).toBe(false); // sábado
    expect(primerDiaHabil("2026-01-10")).toBe("2026-01-12"); // sábado → lunes
    expect(primerDiaHabil("2026-01-05")).toBe("2026-01-05");
  });
  it("un asueto tampoco es hábil", () => {
    expect(esDiaHabil("2026-01-01")).toBe(false);
    expect(primerDiaHabil("2026-01-01")).toBe("2026-01-02");
  });
  it("el día hábil siguiente salta el fin de semana", () => {
    expect(diaHabilSiguiente("2026-01-09")).toBe("2026-01-12");
    expect(diaHabilSiguiente("2026-01-05")).toBe("2026-01-06");
  });
  it("el fin cuenta el inicio como el primer día: 1 día = empieza y termina el mismo día", () => {
    expect(finPorDias("2026-01-05", 1)).toBe("2026-01-05");
    expect(finPorDias("2026-01-05", 5)).toBe("2026-01-09");
    expect(finPorDias("2026-01-05", 6)).toBe("2026-01-12");
  });
  it("los días del rango calculado coinciden con los Days (round trip con diasHabiles)", () => {
    for (const n of [1, 2, 5, 8, 23, 60]) expect(diasHabiles("2026-01-05", finPorDias("2026-01-05", n))).toBe(n);
  });
});

describe("Days válidos", () => {
  it("solo enteros de 1 en adelante", () => {
    expect(diasValidos(3)).toBe(3);
    for (const malo of [0, -1, 1.5, null, undefined, "3", NaN]) expect(diasValidos(malo)).toBeNull();
  });
  it("las fechas ISO se validan de verdad", () => {
    expect(esFechaIso("2026-02-28")).toBe(true);
    expect(esFechaIso("2026-02-30")).toBe(false);
    expect(esFechaIso("26-02-01")).toBe(false);
  });
});

const item = (id: string, dias: unknown, subs: { id: string; dias: unknown }[] = []): NodoCronograma => ({ id, dias, subs });

describe("planificarCronograma", () => {
  it("el primero arranca en la fecha de inicio y cada uno siguiente, el día hábil después del fin del anterior", () => {
    const p = planificarCronograma("2026-01-05", [item("a", 3), item("b", 2), item("c", 1)]);
    expect(p.rangos.get("a")).toEqual({ desde: "2026-01-05", hasta: "2026-01-07" });
    expect(p.rangos.get("b")).toEqual({ desde: "2026-01-08", hasta: "2026-01-09" });
    expect(p.rangos.get("c")).toEqual({ desde: "2026-01-12", hasta: "2026-01-12" }); // salta el fin de semana
  });

  it("una fecha de inicio en fin de semana arranca el siguiente día hábil", () => {
    const p = planificarCronograma("2026-01-10", [item("a", 1)]);
    expect(p.rangos.get("a")).toEqual({ desde: "2026-01-12", hasta: "2026-01-12" });
  });

  it("un item con subelementos toma el mínimo de los inicios y el máximo de los fines de ellos, y ellos van en cadena", () => {
    const p = planificarCronograma("2026-01-05", [
      item("e1", null, [{ id: "s1", dias: 2 }, { id: "s2", dias: 3 }]),
      item("e2", null, [{ id: "s3", dias: 1 }]),
    ]);
    expect(p.rangos.get("s1")).toEqual({ desde: "2026-01-05", hasta: "2026-01-06" });
    expect(p.rangos.get("s2")).toEqual({ desde: "2026-01-07", hasta: "2026-01-09" });
    expect(p.rangos.get("e1")).toEqual({ desde: "2026-01-05", hasta: "2026-01-09" });
    // el 2.º entregable sigue en secuencia: arranca el día hábil después del fin del 1.º
    expect(p.rangos.get("s3")).toEqual({ desde: "2026-01-12", hasta: "2026-01-12" });
    expect(p.rangos.get("e2")).toEqual({ desde: "2026-01-12", hasta: "2026-01-12" });
  });

  it("los Días de un item con subelementos no cuentan (su CPM sale de ellos)", () => {
    const p = planificarCronograma("2026-01-05", [item("e1", 40, [{ id: "s1", dias: 1 }])]);
    expect(p.rangos.get("e1")).toEqual({ desde: "2026-01-05", hasta: "2026-01-05" });
  });

  it("una hoja sin Días no tiene CPM y la cadena sigue desde el último fin calculado", () => {
    const p = planificarCronograma("2026-01-05", [item("a", 2), item("hueco", null), item("c", 1)]);
    expect(p.rangos.has("hueco")).toBe(false);
    expect([...p.sinDias]).toEqual(["hueco"]);
    expect(p.rangos.get("c")).toEqual({ desde: "2026-01-07", hasta: "2026-01-07" });
  });

  it("subelementos sin Días: no tienen CPM; si ninguno tiene, el item tampoco", () => {
    const p = planificarCronograma("2026-01-05", [
      item("e1", null, [{ id: "s1", dias: null }, { id: "s2", dias: 2 }]),
      item("e2", null, [{ id: "s3", dias: null }]),
    ]);
    expect(p.rangos.get("e1")).toEqual({ desde: "2026-01-05", hasta: "2026-01-06" }); // solo cuenta lo que se pudo calcular
    expect(p.rangos.has("e2")).toBe(false);
    expect(p.sinDias.has("s1")).toBe(true);
    expect(p.sinDias.has("s3")).toBe(true);
  });

  it("cambiar el orden de los subelementos recalcula sus fechas", () => {
    const antes = planificarCronograma("2026-01-05", [item("e", null, [{ id: "x", dias: 1 }, { id: "y", dias: 3 }])]);
    const despues = planificarCronograma("2026-01-05", [item("e", null, [{ id: "y", dias: 3 }, { id: "x", dias: 1 }])]);
    expect(antes.rangos.get("x")).toEqual({ desde: "2026-01-05", hasta: "2026-01-05" });
    expect(despues.rangos.get("y")).toEqual({ desde: "2026-01-05", hasta: "2026-01-07" });
    expect(despues.rangos.get("x")).toEqual({ desde: "2026-01-08", hasta: "2026-01-08" });
  });

  it("los asuetos no cuentan como días de trabajo", () => {
    // Inicio mié 2025-12-31 · 3 días: mié 31, vie 2 (el jueves 1 es asueto), lun 5
    const p = planificarCronograma("2025-12-31", [item("a", 3)]);
    expect(p.rangos.get("a")).toEqual({ desde: "2025-12-31", hasta: "2026-01-05" });
  });
});

describe("cpmAutomatico", () => {
  const columnas = [{ nivel: "item", rol: "plan" }, { nivel: "item", rol: "dias_plan" }, { nivel: "sub", rol: "plan" }];
  it("solo el CPM de un nivel con «Days» y con fecha de inicio", () => {
    expect(cpmAutomatico({ fechaInicio: "2026-01-05" }, columnas, { nivel: "item", rol: "plan" })).toBe(true);
    expect(cpmAutomatico({ fechaInicio: null }, columnas, { nivel: "item", rol: "plan" })).toBe(false);
    expect(cpmAutomatico({ fechaInicio: "2026-01-05" }, columnas, { nivel: "sub", rol: "plan" })).toBe(false); // el nivel sub no tiene Días
    expect(cpmAutomatico({ fechaInicio: "2026-01-05" }, columnas, { nivel: "item", rol: "fecha_limite" })).toBe(false);
  });
});
