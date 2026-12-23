import { describe, expect, it } from "vitest";
import {
  asignacionesDeTablero, combinarCarga, conteoPorPersona, faltaPeriodo, lunesDe, semanasLaborales, seTraslapan, tareasEnPeriodo,
  textoTarea, traslapesDe, type Asignacion,
} from "./carga";
import { alertasDe } from "./alertas";
import { calcularTablero } from "./calculos";
import type { Columna, Elemento } from "./tablero";

const r = (desde: string, hasta: string) => ({ desde, hasta });
const col = (id: string, nivel: "item" | "sub", tipo: string, rol: string | null, config: unknown = {}): Columna =>
  ({ id, nivel, titulo: id, tipo, rol, config, orden: 0, ancho: null, oculta: false, mondayColumnId: null });
const el = (id: string, parentId: string | null, valores: Record<string, unknown>): Elemento =>
  ({ id, grupoId: parentId ? null : "g", parentId, nombre: `Tarea ${id}`, orden: 0, valores, responsables: [], mondayItemId: null, actualizadoAt: "" });
const estados = {
  etiquetas: [
    { id: "1", texto: "En curso", color: "#fdab3d", categoria: "en_curso" }, { id: "2", texto: "Listo", color: "#00c875", categoria: "hecho" },
    { id: "3", texto: "On Hold", color: "#a25ddc", categoria: "pausa" }, { id: "4", texto: "Out Of Scope", color: "#808080", categoria: "fuera" },
    { id: "5", texto: "Future Steps", color: "#579bfc", categoria: "sin_iniciar" },
  ],
};
const columnas: Columna[] = [
  col("ir", "item", "persona", "responsable"), col("ip", "item", "timeline", "plan"), col("is", "item", "status", "status", estados),
  col("in", "item", "fecha", "nueva_fecha_limite"), col("if", "item", "fecha", "fin_real"), col("id", "item", "autonumero", "id_elemento"),
  col("sr", "sub", "persona", "responsable"), col("sp", "sub", "timeline", "plan"), col("ss", "sub", "status", "status", estados),
];
const tablero = { id: "t1", nombre: "PM-022 Legacy", categoria: "proyecto" };
const tareas = (elementos: Elemento[]) => asignacionesDeTablero({ tablero, columnas, elementos });
const HOY = "2026-12-23";

describe("asignacionesDeTablero · qué cuenta como tarea", () => {
  it("un item con Responsable, CPM y abierto es una tarea (con su ID y su periodo)", () => {
    expect(tareas([el("a", null, { ir: ["ana"], ip: r("2027-01-04", "2027-01-08"), is: "1", id: "PM-022-001" })])).toEqual([{
      elementoId: "a", tableroId: "t1", tablero: "PM-022 Legacy", nombre: "Tarea a", codigo: "PM-022-001", personas: ["ana"],
      desde: "2027-01-04", hasta: "2027-01-08",
    }]);
  });
  it("sin Status también cuenta; «Future Steps» (sin iniciar) también", () => {
    expect(tareas([el("a", null, { ir: ["ana"], ip: r("2027-01-04", "2027-01-08") }), el("b", null, { ir: ["ana"], ip: r("2027-01-04", "2027-01-08"), is: "5" })])).toHaveLength(2);
  });
  it("hecho, en pausa, fuera de medición o con Fecha Done: no es carga", () => {
    const base = { ir: ["ana"], ip: r("2027-01-04", "2027-01-08") };
    expect(tareas([
      el("a", null, { ...base, is: "2" }), el("b", null, { ...base, is: "3" }), el("c", null, { ...base, is: "4" }),
      el("d", null, { ...base, is: "1", if: "2027-01-06" }),
    ])).toEqual([]);
  });
  it("sin Responsable o sin CPM: no es tarea", () => {
    expect(tareas([el("a", null, { ip: r("2027-01-04", "2027-01-08") }), el("b", null, { ir: ["ana"] }), el("c", null, { ir: [], ip: r("2027-01-04", "2027-01-08") })])).toEqual([]);
  });
  it("con New Limit Date posterior, el periodo llega hasta ella; una anterior no lo acorta", () => {
    expect(tareas([el("a", null, { ir: ["ana"], ip: r("2027-01-04", "2027-01-08"), in: "2027-01-15" })])[0].hasta).toBe("2027-01-15");
    expect(tareas([el("a", null, { ir: ["ana"], ip: r("2027-01-04", "2027-01-08"), in: "2027-01-06" })])[0].hasta).toBe("2027-01-08");
  });
  it("un item cuyos subelementos llevan Responsable y CPM no cuenta: cuentan ellos", () => {
    const t = tareas([
      el("p", null, { ir: ["ana"], ip: r("2027-01-04", "2027-01-15"), is: "1" }),
      el("s1", "p", { sr: ["ana"], sp: r("2027-01-04", "2027-01-08"), ss: "1" }),
      el("s2", "p", { sr: ["beto"], sp: r("2027-01-11", "2027-01-15"), ss: "1" }),
    ]);
    expect(t.map((a) => a.elementoId)).toEqual(["s1", "s2"]);
  });
  it("si sus subelementos no tienen CPM, el item sí cuenta", () => {
    const t = tareas([el("p", null, { ir: ["ana"], ip: r("2027-01-04", "2027-01-15") }), el("s1", "p", { sr: ["ana"] })]);
    expect(t.map((a) => a.elementoId)).toEqual(["p"]);
  });
  it("principal y secundarios son personas de la tarea (sin repetir)", () => {
    expect(tareas([el("a", null, { ir: ["ana", "beto", "ana"], ip: r("2027-01-04", "2027-01-08") })])[0].personas).toEqual(["ana", "beto"]);
  });
  it("un tablero que no es de proyecto no tiene tareas", () => {
    expect(asignacionesDeTablero({ tablero: { ...tablero, categoria: "iniciativas" }, columnas, elementos: [el("a", null, { ir: ["ana"], ip: r("2027-01-04", "2027-01-08") })] })).toEqual([]);
  });
});

const a = (elementoId: string, personas: string[], desde: string, hasta: string, extra: Partial<Asignacion> = {}): Asignacion =>
  ({ elementoId, tableroId: "t1", tablero: "PM-022", nombre: elementoId, codigo: null, personas, desde, hasta, ...extra });

describe("traslapes", () => {
  it("dos periodos se cruzan aunque sea un día (los extremos cuentan)", () => {
    expect(seTraslapan(r("2027-01-04", "2027-01-08"), r("2027-01-08", "2027-01-12"))).toBe(true);
    expect(seTraslapan(r("2027-01-04", "2027-01-08"), r("2027-01-09", "2027-01-12"))).toBe(false);
    expect(seTraslapan(r("2027-01-01", "2027-01-31"), r("2027-01-10", "2027-01-11"))).toBe(true);
  });
  const lista = [
    a("x", ["ana"], "2027-01-04", "2027-01-08"), a("y", ["ana", "beto"], "2027-01-07", "2027-01-12"),
    a("z", ["ana"], "2027-02-01", "2027-02-05"), a("vieja", ["beto"], "2026-12-01", "2026-12-10"),
  ];
  it("las tareas de una persona en un periodo, sin la que se revisa, la más temprana primero", () => {
    expect(tareasEnPeriodo(lista, "ana", r("2027-01-01", "2027-01-31"), HOY).map((t) => t.elementoId)).toEqual(["x", "y"]);
    expect(tareasEnPeriodo(lista, "ana", r("2027-01-01", "2027-01-31"), HOY, "x").map((t) => t.elementoId)).toEqual(["y"]);
  });
  it("una tarea abierta que ya pasó su fin ocupa hasta hoy", () => {
    expect(tareasEnPeriodo(lista, "beto", r(HOY, HOY), HOY).map((t) => t.elementoId)).toEqual(["vieja"]);
    expect(tareasEnPeriodo(lista, "beto", r("2026-12-24", "2026-12-31"), HOY).map((t) => t.elementoId)).toEqual([]);
  });
  it("conteo por persona en un periodo", () => {
    const n = conteoPorPersona(lista, r("2027-01-05", "2027-01-07"), HOY);
    expect(Object.fromEntries(n)).toEqual({ ana: 2, beto: 1 });
  });
  it("traslapesDe: por cada Responsable, sus OTRAS tareas en el mismo periodo; sin cruces no sale", () => {
    const t = traslapesDe(lista, "y", ["ana", "beto"], r("2027-01-07", "2027-01-12"), HOY);
    expect(t.map((x) => [x.personaId, x.tareas.map((y) => y.elementoId)])).toEqual([["ana", ["x"]]]);
    expect(traslapesDe(lista, "z", ["ana"], r("2027-02-01", "2027-02-05"), HOY)).toEqual([]);
  });
  it("combinarCarga: lo que está en pantalla sale de ahí; lo demás (otros tableros y lo que «solo lo mío» oculta), del servidor", () => {
    const servidor = [
      a("viejo", ["ana"], "2027-01-01", "2027-01-02"), a("oculto", ["ana"], "2027-01-01", "2027-01-02", { nombre: null }),
      a("otro", ["ana"], "2027-01-01", "2027-01-02", { tableroId: "t2" }),
    ];
    expect(combinarCarga(servidor, "t1", [a("nuevo", ["ana"], "2027-01-01", "2027-01-02")], new Set(["viejo", "nuevo"])).map((x) => x.elementoId))
      .toEqual(["oculto", "otro", "nuevo"]);
  });
  it("textoTarea: con ID y tablero; sin permiso para verla, solo se cuenta", () => {
    expect(textoTarea(a("x", [], "2027-01-01", "2027-01-02", { codigo: "PM-022-003", nombre: "QA" }))).toBe("PM-022-003 · QA (PM-022)");
    expect(textoTarea(a("x", [], "2027-01-01", "2027-01-02", { nombre: "QA" }), false)).toBe("QA");
    expect(textoTarea(a("x", [], "2027-01-01", "2027-01-02", { nombre: null, tablero: null }))).toBe("Tarea en otro tablero");
  });
});

describe("faltaPeriodo", () => {
  it("con Responsable, abierto y sin CPM: falta; hecho o sin Responsable no", () => {
    expect(faltaPeriodo(columnas, el("a", null, { ir: ["ana"], is: "1" }), undefined)).toBe(true);
    expect(faltaPeriodo(columnas, el("a", null, { ir: ["ana"], is: "2" }), undefined)).toBe(false);
    expect(faltaPeriodo(columnas, el("a", null, { is: "1" }), undefined)).toBe(false);
    expect(faltaPeriodo(columnas, el("a", null, { ir: ["ana"], ip: r("2027-01-04", "2027-01-08") }), undefined)).toBe(false);
  });
  it("un item con subelementos no avisa (su trabajo está en ellos)", () => {
    expect(faltaPeriodo(columnas, el("p", null, { ir: ["ana"] }), [el("s", "p", {})])).toBe(false);
  });
});

describe("semanas", () => {
  it("lunesDe y semanas laborales de lunes a viernes", () => {
    expect(lunesDe("2026-12-23")).toBe("2026-12-21"); // miércoles
    expect(lunesDe("2026-12-27")).toBe("2026-12-21"); // domingo
    expect(lunesDe("2026-12-21")).toBe("2026-12-21");
    expect(semanasLaborales("2026-12-30", 2)).toEqual([r("2026-12-28", "2027-01-01"), r("2027-01-04", "2027-01-08")]);
  });
});

describe("alertas de carga", () => {
  it("alertasDe: sin CPM y riesgo por sobrecarga (con «y N más» pasado el tope)", () => {
    const base = { esSub: false, plan: null, planPadre: null, fechaLimite: null, status: null, hoy: HOY };
    expect(alertasDe({ ...base, faltaPeriodo: true })[0]).toMatch(/Tiene Responsable pero no tiene CPM/);
    const [aviso] = alertasDe({ ...base, traslapes: [{ persona: "Ana", tareas: ["A", "B", "C", "D", "E"] }] });
    expect(aviso).toBe("Riesgo por sobrecarga: Ana tiene 5 tareas más en el mismo periodo (A; B; C y 2 más).");
    expect(alertasDe({ ...base, traslapes: [{ persona: "Ana", tareas: ["A"] }] })[0]).toMatch(/1 tarea más/);
  });
  it("calcularTablero con la carga: avisa al elemento que se cruza y deja la lista de traslapes; sin carga, no revisa", () => {
    const elementos = [
      el("a", null, { ir: ["ana"], ip: r("2027-01-04", "2027-01-08"), is: "1" }),
      el("b", null, { ir: ["ana"], ip: r("2027-01-06", "2027-01-12"), is: "1" }),
      el("c", null, { ir: ["ana"], ip: r("2027-02-01", "2027-02-05"), is: "1" }),
      el("d", null, { ir: ["beto"], is: "1" }),
    ];
    const carga = combinarCarga([a("fuera", ["ana"], "2027-01-08", "2027-01-08", { tableroId: "t9", tablero: "PM-001", nombre: "Otra" })], "t1", tareas(elementos), new Set(elementos.map((x) => x.id)));
    const personas = new Map([["ana", { nombre: "Ana" }], ["beto", { nombre: "Beto" }]]);
    const c = calcularTablero({ columnas, elementos }, { personas, hoy: HOY, carga });
    expect(c.alertas.get("a")).toEqual(["Riesgo por sobrecarga: Ana tiene 2 tareas más en el mismo periodo (Tarea b; Otra (PM-001))."]);
    expect(c.traslapes.get("b")?.[0].tareas.map((x) => x.elementoId)).toEqual(["a", "fuera"]);
    expect(c.alertas.has("c")).toBe(false);
    expect(c.alertas.get("d")?.[0]).toMatch(/no tiene CPM/);
    const sin = calcularTablero({ columnas, elementos }, { personas, hoy: HOY });
    expect(sin.alertas.size).toBe(0);
    expect(sin.traslapes.size).toBe(0);
  });
});
