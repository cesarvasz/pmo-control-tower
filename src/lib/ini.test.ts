import { describe, it, expect } from "vitest";
import { claseDeAprobacion, esAprobadaSinClase, esNoAprobada, esRegresada, esStatusAprobada, nextOrLatest, iniItemStatus, INI_ACTIVE_STS, iniProcess, porDefinirStatus, porDefinirDias, calcIniPMHealth, esperaReminderInfo, buildReminderMap } from "./ini";
import { today, addBusinessDays } from "./business";
import { buildNameResolver } from "./proj";
import type { IniItem, CalMap, MondayColumnValue, MondayItem } from "@/types";

const daysFromToday = (n: number): Date => {
  const d = today();
  d.setDate(d.getDate() + n);
  return d;
};

describe("nextOrLatest", () => {
  const mk = (d: Date) => ({ inicio: d, fin: d });
  it("null para vacío o indefinido", () => {
    expect(nextOrLatest(undefined)).toBeNull();
    expect(nextOrLatest([])).toBeNull();
  });
  it("prefiere la próxima futura", () => {
    const past = mk(daysFromToday(-5));
    const future = mk(daysFromToday(5));
    expect(nextOrLatest([past, future])).toBe(future);
  });
  it("si todas son pasadas, devuelve la última", () => {
    const a = mk(daysFromToday(-10));
    const b = mk(daysFromToday(-2));
    expect(nextOrLatest([a, b])).toBe(b);
  });
});

const iniItem = (o: Partial<IniItem>): IniItem => ({
  id: "A", name: "Ini", grupo: "New", pm: "PM", status: "New", benefit: "",
  estado: "EN TIEMPO", dias: 1, limite: 10, deadline: null, creacion: null, ...o,
});
const emptyCal: CalMap = new Map();
const calWithM1: CalMap = new Map([["A", { M1: [{ inicio: new Date(), fin: new Date() }], M2: [] }]]);

describe("iniItemStatus", () => {
  it("ATRASADO → off-track", () => {
    expect(iniItemStatus(iniItem({ estado: "ATRASADO" }))).toBe("off-track");
  });
  it("activa sin reunión: <3 días hábiles = in-risk, ≥3 = off-track", () => {
    expect(iniItemStatus(iniItem({ dias: 1 }), emptyCal)).toBe("in-risk");
    expect(iniItemStatus(iniItem({ dias: 5 }), emptyCal)).toBe("off-track");
  });
  it("con reunión agendada → on-track", () => {
    expect(iniItemStatus(iniItem({ dias: 5 }), calWithM1)).toBe("on-track");
  });
  describe("reunión que ya pasó sin completarse (sigue en la misma etapa)", () => {
    // Reunión a las 10:00 de Guatemala (16:00 UTC) del día hábil `n` respecto a hoy.
    const reunion = (n: number) => {
      const d = addBusinessDays(today(), n, true);
      const inicio = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate(), 16));
      return { inicio, fin: inicio };
    };
    const cal = (tipo: "M1" | "M2", ...ns: number[]): CalMap =>
      new Map([["A", { M1: tipo === "M1" ? ns.map(reunion) : [], M2: tipo === "M2" ? ns.map(reunion) : [] }]]);

    it("el día hábil siguiente a la Meeting 1 → off-track", () => {
      expect(iniItemStatus(iniItem({ dias: 2 }), cal("M1", -1))).toBe("off-track");
    });
    it("la Meeting 2 de hace varios días, en Meeting 1 → off-track (aunque no venza el plazo de la etapa)", () => {
      expect(iniItemStatus(iniItem({ status: "Meeting 1", dias: 6 }), cal("M2", -4))).toBe("off-track");
    });
    it("el mismo día de la reunión → on-track", () => {
      expect(iniItemStatus(iniItem({ status: "Meeting 1", dias: 6 }), cal("M2", 0))).toBe("on-track");
    });
    it("reprogramada (una pasada y otra por delante) → on-track", () => {
      expect(iniItemStatus(iniItem({ status: "Meeting 1", dias: 6 }), cal("M2", -4, 2))).toBe("on-track");
    });
    it("solo cuenta la reunión de su etapa: una Meeting 1 pasada no vence a una en Meeting 1", () => {
      expect(iniItemStatus(iniItem({ status: "Meeting 1", dias: 6 }), new Map([["A", { M1: [reunion(-4)], M2: [reunion(1)] }]]))).toBe("on-track");
    });
  });
  it("estado no activo → on-track", () => {
    expect(INI_ACTIVE_STS.has('PM "A"')).toBe(false);
    expect(iniItemStatus(iniItem({ status: 'PM "A"', dias: 5 }), emptyCal)).toBe("on-track");
  });
});

const ymdFromToday = (n: number): string => {
  const d = daysFromToday(n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

// Desplazamiento en DÍAS HÁBILES (no calendario) respecto a hoy — usa
// addBusinessDays para que el resultado sea siempre exacto sin importar qué
// día de la semana sea "hoy" cuando corren los tests (a diferencia de
// ymdFromToday, que es calendario puro y no sirve aquí).
const ymdFromBizDays = (n: number): string => {
  const d = addBusinessDays(today(), n, true);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

describe("porDefinirDias / porDefinirStatus (días HÁBILES — fin de semana y asuetos excluidos)", () => {
  it("Meet 2 hace más de 1 día hábil → off-track", () => {
    expect(porDefinirDias(iniItem({ meet2: ymdFromBizDays(-2) }))).toBe(2);
    expect(porDefinirStatus(iniItem({ status: "Meeting 2", meet2: ymdFromBizDays(-2) }))).toBe("off-track");
  });
  it("Meet 2 hoy o el día hábil anterior → on-track", () => {
    expect(porDefinirDias(iniItem({ meet2: ymdFromBizDays(0) }))).toBe(0);
    expect(porDefinirStatus(iniItem({ status: "Meeting 2", meet2: ymdFromBizDays(0) }))).toBe("on-track");
    expect(porDefinirDias(iniItem({ meet2: ymdFromBizDays(-1) }))).toBe(1);
    expect(porDefinirStatus(iniItem({ status: "Meeting 2", meet2: ymdFromBizDays(-1) }))).toBe("on-track");
  });
  it("Meet 2 futura → negativo (días hábiles que faltan), y on-track", () => {
    expect(porDefinirDias(iniItem({ meet2: ymdFromBizDays(3) }))).toBe(-3);
    expect(porDefinirStatus(iniItem({ status: "Meeting 2", meet2: ymdFromBizDays(3) }))).toBe("on-track");
  });
  it("sin fecha → null (días) / on-track (estado)", () => {
    expect(porDefinirDias(iniItem({ meet2: undefined }))).toBeNull();
    expect(porDefinirStatus(iniItem({ status: "Meeting 2" }))).toBe("on-track");
  });
});

describe("calcIniPMHealth incluye Por Definir (Meeting 2)", () => {
  it("un Meeting 2 off-track cuenta en total y baja el índice", () => {
    const items: IniItem[] = [
      iniItem({ id: "A", estado: "POR_DEFINIR", status: "Meeting 2", meet2: ymdFromToday(-5) }),
    ];
    const h = calcIniPMHealth("PM", items, emptyCal);
    expect(h.total).toBe(1);
    expect(h.offTrack).toBe(1);
    expect(h.index).toBe(0);
  });
  it("un Meeting 2 on-track cuenta como sano", () => {
    const items: IniItem[] = [
      iniItem({ id: "A", estado: "POR_DEFINIR", status: "Meeting 2", meet2: ymdFromToday(0) }),
    ];
    const h = calcIniPMHealth("PM", items, emptyCal);
    expect(h.total).toBe(1);
    expect(h.onTrack).toBe(1);
    expect(h.index).toBe(1);
  });
});

describe("esperaReminderInfo (registro real)", () => {
  it("PKU marcado → pausado; sin CKU Mail → sinCorreo", () => {
    expect(esperaReminderInfo(iniItem({ pku: "v", ckuMail: "a@b.com", espera: ymdFromToday(-30) })).pausado).toBe(true);
    expect(esperaReminderInfo(iniItem({ pku: "", ckuMail: "", espera: ymdFromToday(-30) })).sinCorreo).toBe(true);
  });
  it("sin registro y En Espera vencida → 0 enviados y próximo vencido (pendiente)", () => {
    const info = esperaReminderInfo(iniItem({ pku: "", ckuMail: "a@b.com", espera: ymdFromToday(-30) }));
    expect(info.enviados).toBe(0);
    expect(info.vencido).toBe(true);
    expect(info.proximo).toBeInstanceOf(Date);
  });
  it("con 1 envío → próximo = último envío + 10 días háb.", () => {
    const info = esperaReminderInfo(iniItem({ pku: "", ckuMail: "a@b.com", espera: ymdFromToday(-30) }), { count: 1, lastSent: today() });
    expect(info.enviados).toBe(1);
    expect(info.vencido).toBe(false);
    expect(info.faltanDias).toBe(10);
    expect(info.proximo).toBeInstanceOf(Date);
  });
  it("4 correos enviados → completado, sin próximo", () => {
    const info = esperaReminderInfo(iniItem({ pku: "", ckuMail: "a@b.com", espera: ymdFromToday(-60) }), { count: 4, lastSent: daysFromToday(-5) });
    expect(info.enviados).toBe(4);
    expect(info.proximo).toBeNull();
  });
  it("sin fecha En Espera y sin registro → 0 enviados, sin próximo", () => {
    const info = esperaReminderInfo(iniItem({ pku: "", ckuMail: "a@b.com" }));
    expect(info.enviados).toBe(0);
    expect(info.proximo).toBeNull();
  });
});

describe("buildReminderMap", () => {
  it("agrupa por Ini ID: count y última fecha", () => {
    const mk = (iniId: string, fecha: string, numero: number) =>
      ({ fecha, itemId: "x", iniId, nombre: "N", para: "a@b.com", cc: "", numero, espera: "2026-05-01" });
    const map = buildReminderMap([
      mk("IN-1", "2026-05-15", 1), mk("IN-1", "2026-05-29", 2), mk("IN-2", "2026-06-01", 1),
    ]);
    expect(map.get("IN-1")?.count).toBe(2);
    expect(map.get("IN-1")?.lastSent).toEqual(new Date(2026, 4, 29));
    expect(map.get("IN-2")?.count).toBe(1);
    expect(map.has("IN-3")).toBe(false);
  });
});

// ── iniProcess (procesador completo desde items crudos de Monday) ─────────
// IDs de columna del board de Iniciativas (mismos que INI_COL en ini.ts).
const INI_COL_ID = {
  status: "color_mm3a94fr",
  id: "pulse_id_mm3atas7",
  pm: "multiple_person_mm3akwgd",
  benefit: "numeric_mm3ajaxp",
  creRaw: "pulse_log_mm3a84me",
};
const col = (id: string, text: string): MondayColumnValue => ({ id, text });
const mkIni = (name: string, cols: MondayColumnValue[]): MondayItem => ({
  id: name, name, group: { title: "Grupo" }, column_values: cols,
});

describe("aprobación por clase: PM A / B / C", () => {
  it("el status PM \"A\", \"B\" o \"C\" es una aprobación y da la clase (tolera comillas tipográficas y espacios)", () => {
    expect(claseDeAprobacion('PM "A"')).toBe("A");
    expect(claseDeAprobacion('PM "b"')).toBe("B");
    expect(claseDeAprobacion("PM “C”")).toBe("C");
    expect(claseDeAprobacion("  PM C ")).toBe("C");
  });
  it("lo que ya no existe (PM Aprobado, REQ Aprobado) y el resto del embudo no son aprobaciones", () => {
    for (const st of ["PM Aprobado", "REQ Aprobado", "New", "Meeting 1", "Sin Valor Def", "PM \"D\"", ""]) expect(claseDeAprobacion(st)).toBeNull();
  });
  it("iniProcess marca APROBADA con su clase y sin cálculo de plazos", () => {
    const [b] = iniProcess([mkIni("Ini B", [col(INI_COL_ID.status, 'PM "B"'), col(INI_COL_ID.id, "PMO-2"), col(INI_COL_ID.pm, "Ana")])]);
    expect(b).toMatchObject({ estado: "APROBADA", clase: "B", dias: null, deadline: null, id: "PMO-2" });
    expect(iniProcess([mkIni("Vieja", [col(INI_COL_ID.status, "REQ Aprobado")])])).toEqual([]);
  });
});

describe("Regresada y No aprobada (2026-12-14)", () => {
  it("se reconocen sin importar mayúsculas ni espacios, y no son aprobaciones", () => {
    expect(esRegresada(" regresada ")).toBe(true);
    expect(esNoAprobada("No aprobada")).toBe(true);
    for (const st of ["Aprobada", "New", "", "No aprobada ya"]) expect(esRegresada(st)).toBe(false);
    for (const st of ["Aprobada", "New", "", "Regresada"]) expect(esNoAprobada(st)).toBe(false);
    for (const st of ["Regresada", "No aprobada"]) expect(esStatusAprobada(st)).toBe(false); // ni cuentan como aprobadas
  });
  it("iniProcess las deja con su propio estado: sin plazos y fuera de todo lo que mide", () => {
    const [r, n] = iniProcess([
      mkIni("Ini R", [col(INI_COL_ID.status, "Regresada"), col(INI_COL_ID.id, "IN-1"), col(INI_COL_ID.pm, "Ana")]),
      mkIni("Ini N", [col(INI_COL_ID.status, "No aprobada"), col(INI_COL_ID.id, "IN-2"), col(INI_COL_ID.pm, "Ana")]),
    ]);
    expect(r).toMatchObject({ estado: "REGRESADA", id: "IN-1", dias: null, deadline: null });
    expect(n).toMatchObject({ estado: "NO_APROBADA", id: "IN-2", dias: null, deadline: null });
    expect(r.clase).toBeUndefined();
    expect(calcIniPMHealth("Ana", [r, n]).total).toBe(0); // no entran a la salud del PM
  });
});

describe("Aprobada sin Clase (2026-12-09)", () => {
  it("«Aprobada» es una aprobación sin Clase; PM \"X\" sigue dando la suya", () => {
    expect(esAprobadaSinClase("Aprobada")).toBe(true);
    expect(esAprobadaSinClase("  aprobada ")).toBe(true);
    for (const st of ["PM Aprobado", "Aprobada · Clase A", "New", 'PM "A"', ""]) expect(esAprobadaSinClase(st)).toBe(false);
    expect(claseDeAprobacion("Aprobada")).toBeNull();
    for (const st of ["Aprobada", 'PM "A"', "PM “C”"]) expect(esStatusAprobada(st)).toBe(true);
    for (const st of ["New", "Plan Futuro", "Sin Valor Def", ""]) expect(esStatusAprobada(st)).toBe(false);
  });
  it("iniProcess la marca APROBADA sin clase y sin cálculo de plazos", () => {
    const [r] = iniProcess([mkIni("Ini", [col(INI_COL_ID.status, "Aprobada"), col(INI_COL_ID.id, "PMO-7"), col(INI_COL_ID.pm, "Ana")])]);
    expect(r).toMatchObject({ estado: "APROBADA", id: "PMO-7", dias: null, deadline: null });
    expect(r.clase).toBeUndefined();
  });
});

describe("iniProcess", () => {
  it("PM \"A\" → APROBADA sin cálculo de días, conserva id/pm", () => {
    const [r] = iniProcess([mkIni("Ini A", [
      col(INI_COL_ID.status, 'PM "A"'), col(INI_COL_ID.id, "PMO-1"),
      col(INI_COL_ID.pm, "Luis"), col(INI_COL_ID.benefit, "1000"),
    ])]);
    expect(r.estado).toBe("APROBADA");
    expect(r.dias).toBeNull();
    expect(r.id).toBe("PMO-1");
    expect(r.pm).toBe("Luis");
  });

  it("Meeting 2 → POR_DEFINIR; status vacío → SKIP", () => {
    expect(iniProcess([mkIni("B", [col(INI_COL_ID.status, "Meeting 2")])])[0].estado).toBe("POR_DEFINIR");
    expect(iniProcess([mkIni("C", [])])[0].estado).toBe("SKIP");
  });

  it("Cambio Estrategia → CAMBIO_ESTRATEGIA (tolerante a casing/acentos)", () => {
    expect(iniProcess([mkIni("F", [col(INI_COL_ID.status, "Cambio Estrategia")])])[0].estado).toBe("CAMBIO_ESTRATEGIA");
    expect(iniProcess([mkIni("G", [col(INI_COL_ID.status, "cambio estrategia")])])[0].estado).toBe("CAMBIO_ESTRATEGIA");
    expect(iniProcess([mkIni("H", [col(INI_COL_ID.status, "Cambio de Estrategía")])])[0].estado).toBe("CAMBIO_ESTRATEGIA");
  });

  it("New con creación muy antigua → ATRASADO con deadline y límite 5", () => {
    const [r] = iniProcess([mkIni("D", [
      col(INI_COL_ID.status, "New"), col(INI_COL_ID.creRaw, "2020-01-01 08:00:00 UTC"),
    ])]);
    expect(r.estado).toBe("ATRASADO");
    expect(r.limite).toBe(5);
    expect(r.dias).not.toBeNull();
    expect(r.deadline).toBeInstanceOf(Date);
  });

  it("New sin fecha → 'Sin fecha', días y deadline null", () => {
    const [r] = iniProcess([mkIni("E", [col(INI_COL_ID.status, "New")])]);
    expect(r.estado).toBe("Sin fecha");
    expect(r.dias).toBeNull();
    expect(r.deadline).toBeNull();
  });

  describe("Sponsor (lookup del board; llega como email)", () => {
    const SPONSOR_COL = "lookup_mm3bdj38";
    const conSponsor = (name: string, email: string): MondayItem => ({
      id: name, name, group: { title: "Grupo" },
      column_values: [col(INI_COL_ID.status, 'PM "A"'), { id: SPONSOR_COL, text: "", display_value: email }],
    });
    const directorio: MondayItem[] = [{
      id: "1", name: "Gabriela Pineda", group: { title: "RH" },
      column_values: [col("email_mkz5qg4v", "gpineda@c807.com")],
    }];

    it("convierte el email del Sponsor en su nombre con el Directorio RH", () => {
      const [r] = iniProcess([conSponsor("A", "GPineda@c807.com ")], buildNameResolver(directorio));
      expect(r.sponsor).toBe("Gabriela Pineda"); // sin importar mayúsculas ni espacios
    });

    it("si el email no está en el Directorio deja el valor tal cual; sin resolvedor tampoco lo toca", () => {
      expect(iniProcess([conSponsor("B", "otro@c807.com")], buildNameResolver(directorio))[0].sponsor).toBe("otro@c807.com");
      expect(iniProcess([conSponsor("C", "gpineda@c807.com")])[0].sponsor).toBe("gpineda@c807.com");
    });

    it("una Iniciativa sin Sponsor queda con texto vacío (no rompe)", () => {
      expect(iniProcess([mkIni("D", [col(INI_COL_ID.status, 'PM "A"')])], buildNameResolver(directorio))[0].sponsor).toBe("");
    });
  });
});
