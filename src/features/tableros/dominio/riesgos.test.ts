import { describe, expect, it } from "vitest";
import type { ReglaPermiso, UsuarioTableros } from "./permisos";
import {
  accionCriticidad, codigoRiesgo, criticidad, faltaPlan, mitigacionVencida, nivelCriticidad, ordenarRiesgos, permisoRiesgos,
  resumenRiesgos, riesgoAbierto, tieneRiesgos, validarRiesgo,
  type EstadoRiesgo, type Nivel,
} from "./riesgos";

const PROYECTO = { id: "t-proyecto", categoria: "proyecto" };
const usuario = (u: Partial<UsuarioTableros> = {}): UsuarioTableros => ({ rolId: "pm", esAdmin: false, personaId: "p-yo", ...u });
const regla = (r: Partial<ReglaPermiso>): ReglaPermiso => ({ rolId: "pm", tableroId: null, categoria: null, nivel: "ver", columnasEditables: [], soloLoMio: false, ...r });

describe("riesgos · cálculo", () => {
  it("correlativo con tres dígitos", () => {
    expect(codigoRiesgo(1)).toBe("R-001");
    expect(codigoRiesgo(42)).toBe("R-042");
    expect(codigoRiesgo(1234)).toBe("R-1234");
  });

  it("criticidad = probabilidad × impacto, con su nivel (1–2 Baja · 3–4 Media · 6–9 Alta)", () => {
    expect(criticidad({ probabilidad: 3, impacto: 2 })).toBe(6);
    expect([1, 2, 3, 4, 6, 9].map(nivelCriticidad)).toEqual(["Baja", "Baja", "Media", "Media", "Alta", "Alta"]);
  });

  it("vencido: pasó la fecha planificada, no hay fecha real y el riesgo sigue abierto", () => {
    const hoy = "2026-12-29";
    expect(mitigacionVencida({ estado: "En mitigación", fechaPlan: "2026-12-28", fechaReal: null }, hoy)).toBe(true);
    expect(mitigacionVencida({ estado: "En mitigación", fechaPlan: "2026-12-29", fechaReal: null }, hoy)).toBe(false);
    expect(mitigacionVencida({ estado: "Mitigado", fechaPlan: "2026-12-01", fechaReal: null }, hoy)).toBe(false);
    expect(mitigacionVencida({ estado: "Identificado", fechaPlan: null, fechaReal: null }, hoy)).toBe(false);
    expect(mitigacionVencida({ estado: "En mitigación", fechaPlan: "2026-12-01", fechaReal: "2026-12-02" }, hoy)).toBe(false);
    expect(mitigacionVencida({ estado: "Materializado", fechaPlan: "2026-12-01", fechaReal: null }, hoy)).toBe(false);
  });

  it("orden: abiertos del más crítico al menos, luego materializados, al final mitigados y cerrados", () => {
    const r = (numero: number, probabilidad: Nivel, impacto: Nivel, estado: EstadoRiesgo) => ({ numero, probabilidad, impacto, estado });
    const lista = [
      r(1, 1, 1, "Identificado"), r(2, 3, 3, "Cerrado"), r(3, 2, 3, "En mitigación"), r(4, 3, 2, "Materializado"), r(5, 1, 2, "Mitigado"),
    ];
    expect(ordenarRiesgos(lista).map((x) => x.numero)).toEqual([3, 1, 4, 2, 5]);
  });


  it("cada nivel con lo que pide (tabla de criticidad del PMIS)", () => {
    expect(accionCriticidad("Alta")).toBe("Plan obligatorio y escalar al sponsor");
    expect(accionCriticidad("Media")).toBe("Plan y revisión semanal del PM");
    expect(accionCriticidad("Baja")).toBe("Monitorear");
  });

  it("materializado deja de ser riesgo abierto (se gestiona como incidente)", () => {
    expect(["Identificado", "En mitigación", "Mitigado", "Materializado", "Cerrado"].map((e) => riesgoAbierto(e as EstadoRiesgo)))
      .toEqual([true, true, false, false, false]);
  });

  it("Alta abierto sin plan: falta el plan", () => {
    expect(faltaPlan({ estado: "Identificado", probabilidad: 3, impacto: 2, plan: "  " })).toBe(true);
    expect(faltaPlan({ estado: "Identificado", probabilidad: 3, impacto: 2, plan: "Acciones" })).toBe(false);
    expect(faltaPlan({ estado: "Identificado", probabilidad: 2, impacto: 2, plan: "" })).toBe(false);
    expect(faltaPlan({ estado: "Cerrado", probabilidad: 3, impacto: 3, plan: "" })).toBe(false);
  });

  it("resumen: matriz y niveles con los abiertos, más vencidos, Alta sin plan y materializados", () => {
    const r = (probabilidad: Nivel, impacto: Nivel, estado: EstadoRiesgo, extra: { plan?: string; fechaPlan?: string } = {}) =>
      ({ probabilidad, impacto, estado, plan: extra.plan ?? "x", fechaPlan: extra.fechaPlan ?? null, fechaReal: null });
    const lista = [
      r(3, 3, "Identificado", { plan: "" }), r(3, 3, "En mitigación", { fechaPlan: "2026-12-01" }), r(1, 3, "Identificado"),
      r(1, 1, "Identificado"), r(2, 2, "Materializado"), r(3, 3, "Cerrado"),
    ];
    const s = resumenRiesgos(lista, "2026-12-29");
    expect(s.abiertos).toHaveLength(4);
    expect(s.matriz[3][3]).toHaveLength(2);
    expect(s.matriz[1][3]).toHaveLength(1);
    expect(s.matriz[2][2]).toHaveLength(0);
    expect(s.porNivel).toEqual({ Alta: 2, Media: 1, Baja: 1 });
    expect({ vencidos: s.vencidos, sinPlan: s.sinPlan, materializados: s.materializados }).toEqual({ vencidos: 1, sinPlan: 1, materializados: 1 });
  });
  it("solo en tableros de proyecto", () => {
    expect(tieneRiesgos(PROYECTO)).toBe(true);
    expect(tieneRiesgos({ categoria: "pml" })).toBe(false);
  });
});

describe("riesgos · validar", () => {
  const base = { nombre: "  Retraso   del proveedor ", probabilidad: 2, impacto: "2" };

  it("limpia el texto y pone los valores por defecto", () => {
    const v = validarRiesgo({ ...base, descripcion: "Debido a…\r\n\r\n\r\nfin  ", plan: "" });
    expect(v).toEqual({
      ok: true,
      datos: {
        nombre: "Retraso del proveedor", probabilidad: 2, impacto: 2, estrategia: null, estado: "Identificado", responsablePersonaId: null,
        fechaPlan: null, fechaReal: null, descripcion: "Debido a…\n\nfin", plan: "",
      },
    });
  });

  it("acepta estrategia, estado, responsable y fechas válidas", () => {
    const v = validarRiesgo({
      ...base, estrategia: "Mitigar", estado: "Mitigado", responsablePersonaId: "0b0c2a2e-1a3d-4c4b-9f00-123456789abc",
      fechaPlan: "2027-01-15", fechaReal: "2027-01-14",
    });
    expect(v.ok && v.datos).toMatchObject({ estrategia: "Mitigar", estado: "Mitigado", fechaPlan: "2027-01-15", fechaReal: "2027-01-14" });
  });

  it("explica qué falta o qué está mal", () => {
    const error = (d: Record<string, unknown>) => { const v = validarRiesgo(d); return v.ok ? null : v.error; };
    expect(error({ ...base, nombre: " " })).toMatch(/nombre/);
    expect(error({ ...base, probabilidad: 4 })).toMatch(/probabilidad/);
    expect(error({ ...base, impacto: null })).toMatch(/impacto/);
    expect(error({ ...base, estrategia: "Ignorar" })).toMatch(/Estrategia/);
    expect(error({ ...base, estado: "Perdido" })).toMatch(/Estado/);
    expect(error({ ...base, responsablePersonaId: "Juan" })).toMatch(/Responsable/);
    expect(error({ ...base, fechaPlan: "2027-02-30" })).toMatch(/planificada/);
    expect(error({ ...base, fechaReal: "mañana" })).toMatch(/real/);
    expect(error({ ...base, probabilidad: 3, impacto: 3, plan: "" })).toMatch(/plan de mitigación/);
    expect(error({ ...base, probabilidad: 3, impacto: 3, plan: "", estado: "Cerrado" })).toBeNull();
  });
});

describe("riesgos · permisos", () => {
  it("Admin edita siempre; quien solo ve el tablero, solo ve; quien edita el tablero completo, edita", () => {
    expect(permisoRiesgos(usuario({ esAdmin: true }), PROYECTO, [])).toEqual({ ver: true, editar: true });
    expect(permisoRiesgos(usuario(), PROYECTO, [regla({ categoria: "proyecto", nivel: "ver" })])).toEqual({ ver: true, editar: false });
    expect(permisoRiesgos(usuario({ pmDe: ["t-proyecto"] }), PROYECTO, [regla({ categoria: "proyecto", nivel: "ver" })])).toEqual({ ver: true, editar: true });
    expect(permisoRiesgos(usuario({ rolId: "otro" }), PROYECTO, [regla({ categoria: "proyecto" })])).toEqual({ ver: false, editar: false });
  });

  it("con «solo lo mío» no edita los riesgos (son de todo el proyecto)", () => {
    const reglas = [regla({ categoria: "proyecto", nivel: "editar_valores", soloLoMio: true })];
    expect(permisoRiesgos(usuario(), PROYECTO, reglas)).toEqual({ ver: true, editar: false });
  });
});
