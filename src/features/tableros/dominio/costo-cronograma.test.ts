import { describe, expect, it } from "vitest";
import { calcularTablero, valorDeCelda } from "./calculos";
import type { Columna, Elemento } from "./tablero";
import { calcularCronograma, diasHabiles, sobrecosto, sumarCronogramas } from "./costo-cronograma";

const SIN_ASUETOS = new Set<string>();

describe("diasHabiles", () => {
  it("cuenta lunes a viernes con los dos extremos incluidos", () => {
    expect(diasHabiles("2026-12-07", "2026-12-11", SIN_ASUETOS)).toBe(5); // lunes → viernes
    expect(diasHabiles("2026-12-07", "2026-12-07", SIN_ASUETOS)).toBe(1);
    expect(diasHabiles("2026-12-07", "2026-12-14", SIN_ASUETOS)).toBe(6); // lunes → lunes siguiente
  });
  it("no cuenta sábados, domingos ni asuetos", () => {
    expect(diasHabiles("2026-12-12", "2026-12-13", SIN_ASUETOS)).toBe(0);
    expect(diasHabiles("2026-12-21", "2026-12-25", new Set(["2026-12-24", "2026-12-25"]))).toBe(3);
  });
  it("usa los asuetos de la app por defecto (Navidad 2026)", () => {
    expect(diasHabiles("2026-12-24", "2026-12-25")).toBe(0);
  });
  it("hasta antes de desde = 0", () => {
    expect(diasHabiles("2026-12-11", "2026-12-07", SIN_ASUETOS)).toBe(0);
  });
});

describe("calcularCronograma", () => {
  const plan = { desde: "2026-01-05", hasta: "2026-01-09" }; // lunes a viernes = 5 días
  const base = { horasDia: 4, plan, nuevaFecha: null, fechaDone: null, tarifas: [10] };

  it("plan: horas por día × días del CPM, y su costo con la tarifa del rol", () => {
    expect(calcularCronograma(base)).toMatchObject({ horasPlan: 20, costoPlan: 200, costo: 200, origenFin: "cpm", fechaFin: "2026-01-09" });
  });
  it("con Nueva fecha límite el costo se calcula hasta esa fecha y es sobrecosto", () => {
    const c = calcularCronograma({ ...base, nuevaFecha: "2026-01-14" }); // 8 días hábiles
    expect(c).toMatchObject({ horasPlan: 20, costoPlan: 200, costo: 320, origenFin: "nueva" });
    expect(sobrecosto(c)).toBe(120);
  });
  it("con Fecha Done manda esa fecha (aunque haya Nueva fecha límite)", () => {
    const c = calcularCronograma({ ...base, nuevaFecha: "2026-01-14", fechaDone: "2026-01-12" }); // 6 días
    expect(c).toMatchObject({ costo: 240, origenFin: "done" });
    expect(sobrecosto(c)).toBe(40);
  });
  it("si se cierra antes de lo planeado el costo baja y no hay sobrecosto", () => {
    const c = calcularCronograma({ ...base, fechaDone: "2026-01-07" });
    expect(c.costo).toBe(120);
    expect(sobrecosto(c)).toBe(0);
  });
  it("sin horas por día, sin CPM o sin tarifa: lo que no se puede calcular queda vacío", () => {
    expect(calcularCronograma({ ...base, horasDia: null })).toMatchObject({ horasPlan: null, costo: null });
    expect(calcularCronograma({ ...base, plan: null })).toMatchObject({ horasPlan: null, costoPlan: null });
    expect(calcularCronograma({ ...base, tarifas: [] })).toMatchObject({ horasPlan: 20, costoPlan: null, costo: null });
    expect(calcularCronograma({ ...base, tarifas: [10, null] }).costo).toBeNull();
  });
  it("varios Responsables: promedio de sus costos por hora", () => {
    expect(calcularCronograma({ ...base, tarifas: [10, 20] }).costoPlan).toBe(300);
  });
});

describe("sumarCronogramas", () => {
  it("suma lo de los subelementos y deja vacío lo que ninguno tiene", () => {
    const a = calcularCronograma({ horasDia: 2, plan: { desde: "2026-01-05", hasta: "2026-01-06" }, nuevaFecha: null, fechaDone: null, tarifas: [10] });
    const b = calcularCronograma({ horasDia: 1, plan: { desde: "2026-01-05", hasta: "2026-01-09" }, nuevaFecha: "2026-01-12", fechaDone: null, tarifas: [20] });
    const s = sumarCronogramas([a, b, calcularCronograma({ horasDia: null, plan: null, nuevaFecha: null, fechaDone: null, tarifas: [] })]);
    expect(s).toMatchObject({ horasPlan: 9, costoPlan: 140, costo: 160 });
    expect(sumarCronogramas([])).toMatchObject({ horasPlan: null, costoPlan: null, costo: null });
  });
});

describe("calcularTablero · Horas plan y Costo por CPM", () => {
  const col = (id: string, nivel: "item" | "sub", titulo: string, tipo: string, rol: string | null = null, config: unknown = {}): Columna =>
    ({ id, tableroId: "t", nivel, titulo, tipo, rol, config, orden: 0, ancho: null, oculta: false, mondayColumnId: null } as unknown as Columna);
  const el = (id: string, parentId: string | null, valores: Record<string, unknown>): Elemento =>
    ({ id, tableroId: "t", grupoId: parentId ? null : "g", parentId, nombre: id, orden: 0, valores, responsables: [], mondayItemId: null } as unknown as Elemento);
  const nivel = (n: "item" | "sub") => [
    col(`r${n}`, n, "Responsable", "persona", "responsable"), col(`p${n}`, n, "CPM", "timeline", "plan"),
    col(`n${n}`, n, "Nueva fecha límite", "fecha", "nueva_fecha_limite"), col(`f${n}`, n, "Fecha Done", "fecha", "fin_real"),
    col(`h${n}`, n, "Horas por día", "numero", "horas_dia"), col(`hp${n}`, n, "Horas plan", "horas_plan", "esfuerzo_plan"),
    col(`cp${n}`, n, "Costo plan", "costo_cpm", "costo_plan", { modo: "plan" }), col(`c${n}`, n, "Costo", "costo_cpm", "costo", { modo: "real" }),
  ];
  const columnas = [...nivel("item"), ...nivel("sub")];
  const personas = new Map([["ana", { nombre: "Ana", costoHora: 10 }]]);
  const lun = { desde: "2026-01-05", hasta: "2026-01-09" };

  it("un elemento: horas plan, costo plan y costo con Nueva fecha límite (rojo = sobrecosto)", () => {
    const elementos = [el("a", null, { ritem: ["ana"], pitem: lun, hitem: 4, nitem: "2026-01-14" })];
    const c = calcularTablero({ columnas, elementos }, { personas });
    const v = c.valores.get("a")!;
    expect(v.hpitem).toBe(20);
    expect(v.cpitem).toBe(200);
    expect(v.citem).toBe(320);
    expect(c.sobrecostos.get("a:citem")).toBe(120);
    expect(c.sobrecostos.has("a:cpitem")).toBe(false);
    expect(valorDeCelda(c, elementos[0], columnas.find((x) => x.id === "citem")!)).toBe(320);
  });
  it("un item con subelementos suma los de ellos y su propia hora por día queda vacía y derivada", () => {
    const elementos = [
      el("a", null, { hitem: 99, ritem: ["ana"], pitem: lun }),
      el("s1", "a", { rsub: ["ana"], psub: lun, hsub: 2 }),
      el("s2", "a", { rsub: ["ana"], psub: lun, hsub: 1, fsub: "2026-01-12" }),
    ];
    const c = calcularTablero({ columnas, elementos }, { personas });
    const a = c.valores.get("a")!;
    expect(a.hpitem).toBe(15); // 2×5 + 1×5
    expect(a.cpitem).toBe(150);
    expect(a.citem).toBe(160); // s1 plan 100 + s2 hasta el 12 (6 días) 60
    expect(c.derivadas.has("a:hitem")).toBe(true);
    expect(valorDeCelda(c, elementos[0], columnas.find((x) => x.id === "hitem")!)).toBeNull();
    expect(c.sobrecostos.get("a:citem")).toBe(10);
    expect(c.sobrecostos.get("s2:csub")).toBe(10);
    expect(c.sobrecostos.has("s1:csub")).toBe(false);
  });
});
