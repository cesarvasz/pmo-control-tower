import { describe, expect, it } from "vitest";
import { alertasDe, type EntradaAlertas } from "./alertas";
import { calcularTablero } from "./calculos";
import type { Columna, Elemento } from "./tablero";

const base: EntradaAlertas = { esSub: false, plan: null, planPadre: null, fechaLimite: null, status: null, hoy: "2026-12-10" };
const r = (desde: string, hasta: string) => ({ desde, hasta });

describe("alertasDe · CPM del subelemento dentro del CPM del padre", () => {
  const sub = { ...base, esSub: true };
  it("dentro del padre (también justo en sus bordes): sin alerta", () => {
    expect(alertasDe({ ...sub, plan: r("2026-12-12", "2026-12-15"), planPadre: r("2026-12-10", "2026-12-20") })).toEqual([]);
    expect(alertasDe({ ...sub, plan: r("2026-12-10", "2026-12-20"), planPadre: r("2026-12-10", "2026-12-20") })).toEqual([]);
  });
  it("se sale por el inicio, por el fin o por ambos: alerta", () => {
    for (const plan of [r("2026-12-09", "2026-12-15"), r("2026-12-12", "2026-12-21"), r("2026-12-01", "2026-12-30")]) {
      const a = alertasDe({ ...sub, plan, planPadre: r("2026-12-10", "2026-12-20") });
      expect(a).toHaveLength(1);
      expect(a[0]).toMatch(/se sale del CPM del elemento padre/);
    }
  });
  it("el padre sin CPM: avisa que no se puede comprobar; un subelemento sin CPM no avisa nada", () => {
    expect(alertasDe({ ...sub, plan: r("2026-12-12", "2026-12-15"), planPadre: null })[0]).toMatch(/padre no tiene CPM/);
    expect(alertasDe({ ...sub, plan: null, planPadre: r("2026-12-10", "2026-12-20") })).toEqual([]);
  });
  it("un item no se compara con nadie", () => {
    expect(alertasDe({ ...base, plan: r("2026-12-12", "2026-12-15"), planPadre: r("2026-01-01", "2026-01-02") })).toEqual([]);
  });
});

describe("alertasDe · fecha límite vencida", () => {
  it("vencida con «Working on it» o «Future Steps» (o «En curso», sin tildes ni mayúsculas): alerta", () => {
    for (const status of ["Working on it", "FUTURE STEPS", "En curso", "future  steps"]) {
      const a = alertasDe({ ...base, fechaLimite: "2026-12-09", status });
      expect(a, status).toHaveLength(1);
      expect(a[0]).toMatch(/fecha límite .* ya pasó/);
    }
  });
  it("vencida con otro status (Done, Stuck, On Hold…): sin alerta", () => {
    for (const status of ["Done", "Listo", "Atascado", "On Hold", "Stuck"]) expect(alertasDe({ ...base, fechaLimite: "2026-12-09", status })).toEqual([]);
  });
  it("hoy o futura, o sin fecha o sin status: sin alerta", () => {
    expect(alertasDe({ ...base, fechaLimite: "2026-12-10", status: "En curso" })).toEqual([]);
    expect(alertasDe({ ...base, fechaLimite: "2026-12-11", status: "En curso" })).toEqual([]);
    expect(alertasDe({ ...base, fechaLimite: null, status: "En curso" })).toEqual([]);
    expect(alertasDe({ ...base, fechaLimite: "2026-12-01", status: null })).toEqual([]);
  });
  it("las dos alertas a la vez salen las dos", () => {
    expect(alertasDe({ ...base, esSub: true, plan: r("2026-11-01", "2026-12-15"), planPadre: r("2026-12-01", "2026-12-20"), fechaLimite: "2026-12-01", status: "En curso" })).toHaveLength(2);
  });
});

describe("calcularTablero · columna Alertas", () => {
  const col = (id: string, nivel: "item" | "sub", titulo: string, tipo: string, rol: string | null = null, config: unknown = {}): Columna =>
    ({ id, tableroId: "t", nivel, titulo, tipo, rol, config, orden: 0, ancho: null, oculta: false, mondayColumnId: null } as unknown as Columna);
  const el = (id: string, parentId: string | null, valores: Record<string, unknown>): Elemento =>
    ({ id, tableroId: "t", grupoId: parentId ? null : "g", parentId, nombre: id, orden: 0, valores, responsables: [], mondayItemId: null } as unknown as Elemento);
  const estados = { etiquetas: [{ id: "1", texto: "En curso", color: "#fdab3d", categoria: "en_curso" }, { id: "2", texto: "Listo", color: "#00c875", categoria: "hecho" }] };
  const columnas = [
    col("ip", "item", "CPM", "timeline", "plan"), col("is", "item", "Status", "status", "status", estados), col("ia", "item", "Alertas", "alertas"),
    col("sp", "sub", "CPM", "timeline", "plan"), col("ss", "sub", "Status", "status", "status", estados), col("sa", "sub", "Alertas", "alertas"),
    col("sf", "sub", "Fecha límite", "fecha", "fecha_limite"),
  ];

  it("con el CPM del padre calculado (2026-12-30) ningún subelemento se sale: el padre va del primer inicio al último fin", () => {
    const elementos = [
      el("padre", null, { ip: r("2026-12-10", "2026-12-20"), is: "2" }), // lo guardado (viejo) ya no cuenta
      el("bien", "padre", { sp: r("2026-12-11", "2026-12-12"), ss: "1" }),
      el("tarde", "padre", { sp: r("2026-12-18", "2026-12-25"), ss: "1" }),
    ];
    const c = calcularTablero({ columnas, elementos }, { personas: new Map(), hoy: "2026-12-10" });
    expect(c.valores.get("padre")?.ip).toEqual(r("2026-12-11", "2026-12-25"));
    expect(c.derivadas.has("padre:ip")).toBe(true); // no se edita a mano
    for (const id of ["padre", "bien", "tarde"]) expect(c.alertas.has(id)).toBe(false);
  });

  it("avisa la fecha límite vencida con status «En curso» y no con «Listo»", () => {
    const elementos = [
      el("padre", null, { ip: r("2026-11-01", "2026-12-30") }),
      el("tarde", "padre", { sf: "2026-12-01", ss: "1" }),
      el("hecho", "padre", { sf: "2026-12-01", ss: "2" }),
    ];
    const c = calcularTablero({ columnas, elementos }, { personas: new Map(), hoy: "2026-12-10" });
    expect((c.valores.get("tarde")?.sa as string[])[0]).toMatch(/ya pasó/);
    expect(c.valores.get("hecho")?.sa).toBeNull();
  });

  it("las alertas de cada elemento salen aunque el tablero no tenga columna «Alertas» (botón general)", () => {
    const sinColumna = columnas.filter((x) => x.tipo !== "alertas");
    const elementos = [
      el("padre", null, { ip: r("2026-11-01", "2026-12-30"), is: "2" }),
      el("bien", "padre", { sf: "2026-12-20", ss: "1" }),
      el("mal", "padre", { sf: "2026-12-01", ss: "1" }),
    ];
    const c = calcularTablero({ columnas: sinColumna, elementos }, { personas: new Map(), hoy: "2026-12-10" });
    expect([...c.alertas.keys()]).toEqual(["mal"]);
    expect(c.alertas.get("mal")![0]).toMatch(/ya pasó/);
  });
});

describe("alertasDe · Hito de varios días", () => {
  it("un Hito con CPM de varios días avisa; de un día o sin CPM, no", () => {
    expect(alertasDe({ ...base, esHito: true, plan: r("2026-12-14", "2026-12-16") })[0]).toMatch(/Es un Hito y su CPM dura varios días/);
    expect(alertasDe({ ...base, esHito: true, plan: r("2026-12-14", "2026-12-14") })).toEqual([]);
    expect(alertasDe({ ...base, esHito: true, plan: null })).toEqual([]);
    expect(alertasDe({ ...base, esHito: false, plan: r("2026-12-14", "2026-12-16") })).toEqual([]);
  });
});
