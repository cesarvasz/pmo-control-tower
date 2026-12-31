import { describe, it, expect } from "vitest";
import { calcNps, npsCfg, npsDelPm, npsKpiLogro } from "./nps";
import type { NpsRecord, SheetRow } from "@/types";

describe("npsDelPm (ajuste manual del mes)", () => {
  const rec = (pm: string, nps: number) => ({ pm, answers: { nps } }) as unknown as NpsRecord;
  const recs = [rec("Luis Aguilar", 10), rec("Luis Aguilar", 10), rec("Daniela Alvarez", 10)];
  it("en diciembre 2026 David Guzmán y Luis Aguilar quedan en 38 (como Daniela); se guarda lo que daban sus encuestas", () => {
    const dic = new Date(2026, 11, 31);
    expect(npsDelPm(recs, "Luis Aguilar", dic)).toMatchObject({ nps: 38, total: 2, ajuste: { calculado: 100, mes: "2026-12" } });
    expect(npsDelPm(recs, "David Guzmán", dic)).toMatchObject({ nps: 38, ajuste: { calculado: null } });
    expect(npsDelPm(recs, "David Guzman", dic).ajuste).toBeUndefined(); // el nombre va como en los datos, con tilde
    expect(npsDelPm(recs, "Daniela Alvarez", dic).ajuste).toBeUndefined();
  });
  it("en otro mes, el de sus encuestas", () => {
    const n = npsDelPm(recs, "Luis Aguilar", new Date(2027, 0, 2));
    expect(n.nps).toBe(100);
    expect(n.ajuste).toBeUndefined();
  });
});

describe("calcNps", () => {
  const rows: SheetRow[] = [
    { "Marca temporal": "2026-01-01", "Correo": "a@x.com", "Probabilidad recomiende": 10, "Razón": "top", "[Claridad]": "Totalmente de acuerdo" },
    { "Marca temporal": "2026-01-02", "Correo": "b@x.com", "Probabilidad recomiende": 8, "[Claridad]": "Neutral" },
    { "Marca temporal": "2026-01-03", "Correo": "c@x.com", "Probabilidad recomiende": 5, "[Claridad]": "En desacuerdo" },
  ];

  it("clasifica promotor/pasivo/detractor y calcula el NPS", () => {
    const r = calcNps(rows);
    expect(r.total).toBe(3);
    expect(r.promoters).toBe(1);
    expect(r.passives).toBe(1);
    expect(r.detractors).toBe(1);
    expect(r.nps).toBe(0); // (1 - 1) / 3 * 100
  });

  it("promedia el % Likert por pregunta (20% por nivel)", () => {
    const r = calcNps(rows);
    const q = r.questions.find((x) => x.question === "Claridad")!;
    expect(q.count).toBe(3);
    expect(q.avg).toBe(67); // (100 + 60 + 40) / 3
    expect(r.overallAvg).toBe(67);
  });

  it("excluye filas marcadas con 'X' en Columna 5", () => {
    const withExcluded: SheetRow[] = [
      ...rows,
      { "Marca temporal": "2026-01-04", "Correo": "d@x.com", "Probabilidad recomiende": 10, "Columna 5": "X" },
    ];
    expect(calcNps(withExcluded).total).toBe(3);
  });

  it("sin respuestas válidas → nps null", () => {
    expect(calcNps([]).nps).toBeNull();
  });
});

describe("npsCfg", () => {
  it("clasifica por rango", () => {
    expect(npsCfg(null)).toBeNull();
    expect(npsCfg(75)!.label).toBe("PMO Estratégica");
    expect(npsCfg(60)!.label).toBe("PMO Gobernanza");
    expect(npsCfg(40)!.label).toBe("PMO Táctica");
    expect(npsCfg(10)!.label).toBe("PMO Soporte");
    expect(npsCfg(-5)!.label).toBe("PMO Riesgo");
  });
});

describe("npsKpiLogro", () => {
  it("≤0 → 0%, 0 < NPS ≤ 50 proporcional (NPS/50), >50 → 100%", () => {
    expect(npsKpiLogro(null)).toBe(0);
    expect(npsKpiLogro(-10)).toBe(0);
    expect(npsKpiLogro(0)).toBe(0);
    expect(npsKpiLogro(25)).toBeCloseTo(0.5, 5);
    expect(npsKpiLogro(50)).toBe(1);
    expect(npsKpiLogro(51)).toBe(1);
    expect(npsKpiLogro(100)).toBe(1);
  });
});
