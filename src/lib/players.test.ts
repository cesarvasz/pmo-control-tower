import { describe, it, expect } from "vitest";
import { sameCku, swapPmCku } from "@/lib/players";
import { lateExcused, type DelayMap } from "@/lib/delay";

const m = (responsible: string | null): DelayMap =>
  ({ x: { responsible } } as unknown as DelayMap);

describe("swapPmCku — para un CKU penaliza 'CKU' en vez de 'PM'", () => {
  it("CKU penaliza, PM excusa", () => {
    expect(lateExcused("x", swapPmCku(m("CKU")))).toBe(false);
    expect(lateExcused("x", swapPmCku(m("PM")))).toBe(true);
  });
  it("sin asignar sigue penalizando y los demás responsables excusan", () => {
    expect(lateExcused("x", swapPmCku({}))).toBe(false);
    expect(lateExcused("x", swapPmCku(m("Sponsor")))).toBe(true);
    expect(lateExcused("x", swapPmCku(m("Sin reproceso")))).toBe(true);
  });
  it("no muta el mapa original", () => {
    const orig = m("CKU");
    swapPmCku(orig);
    expect(orig.x.responsible).toBe("CKU");
  });
});

import { buildCkuScope, ckuDeEmail, ckuNameForEmail, cuentaEnPlayers, PLAYER_CKUS } from "@/lib/players";
import { esRolCku } from "@/lib/permissions";
import { calcNpsFromRecords } from "@/lib/nps";
import type { MondayItem, NpsRecord } from "@/types";

const hr = (name: string, email: string, role: string) =>
  ({ id: name, name, group: { title: "x" }, column_values: [
    { id: "email_mkz5qg4v", text: email }, { id: "dropdown_mkz53tjj", text: role },
  ] } as unknown as MondayItem);

describe("ckuNameForEmail", () => {
  const items = [hr("Javier Juarez", "JJ@x.com", "CKU"), hr("Ana PM", "ana@x.com", "PM"), hr("Multi", "m@x.com", "DEV, CKU")];
  it("devuelve el nombre solo si el Role incluye CKU (sin importar mayúsculas)", () => {
    expect(ckuNameForEmail(items, "jj@x.com")).toBe("Javier Juarez");
    expect(ckuNameForEmail(items, "m@x.com")).toBe("Multi");
    expect(ckuNameForEmail(items, "ana@x.com")).toBeNull();
    expect(ckuNameForEmail(items, "otro@x.com")).toBeNull();
    expect(ckuNameForEmail(items, "")).toBeNull();
  });
});

const rec = (over: Partial<NpsRecord>): NpsRecord => ({
  answers: { nps: 10 }, pm: "", invalidated: false, respondentEmail: "", submittedAt: "", reqCode: "", reqId: "", ...over,
});

describe("NPS de encuestas enviadas por CKU", () => {
  it("no entran al NPS global ni al de un PM", () => {
    const records = [rec({ pm: "PM1", reqId: "r1" }), rec({ pm: "PM1", reqId: "r1", cku: "Javier Juarez" })];
    expect(calcNpsFromRecords(records).total).toBe(1);
    expect(calcNpsFromRecords(records, "PM1").total).toBe(1);
  });
  it("solo cuentan para el player de ese CKU, no las de los PM sobre sus PML", () => {
    const base = { ini: [], proj: [], projBoards: [] } as never as Parameters<typeof buildCkuScope>[1];
    const data = {
      ...base,
      req: [{ id: "r1", cku: "Javier Juarez" }] as never,
      npsRecords: [
        rec({ pm: "PM1", reqId: "r1" }),                                  // enviada por el PM → no cuenta
        rec({ pm: "PM1", reqId: "r1", cku: "Javier Juarez" }),           // enviada por el CKU → cuenta
        rec({ pm: "PM1", reqId: "r1", cku: "Victoria Escobar" }),        // de otro CKU → no cuenta
      ],
    } as Parameters<typeof buildCkuScope>[1];
    const s = buildCkuScope("Javier Juarez", data);
    expect(s.npsRecords).toHaveLength(1);
    expect(calcNpsFromRecords(s.npsRecords, "Javier Juarez").total).toBe(1);
  });
  it("sin encuestas propias el NPS del CKU queda sin dato", () => {
    const data = { ini: [], proj: [], projBoards: [], req: [{ id: "r1", cku: "Javier Juarez" }] as never,
      npsRecords: [rec({ pm: "PM1", reqId: "r1" })] } as Parameters<typeof buildCkuScope>[1];
    const s = buildCkuScope("Javier Juarez", data);
    expect(calcNpsFromRecords(s.npsRecords, "Javier Juarez").nps).toBeNull();
  });
});

describe("Iniciativas en 'Sin Valor Def' (EN_ESPERA) no se toman en cuenta en Players", () => {
  const ini = (id: string, estado: string, cku = "Javier Juarez") => ({ id, estado, cku, pm: "Luis" });
  const data = (inis: ReturnType<typeof ini>[]) =>
    ({ ini: inis, req: [], proj: [], projBoards: [], npsRecords: [] }) as never as Parameters<typeof buildCkuScope>[1];

  it("cuentaEnPlayers deja fuera solo EN_ESPERA", () => {
    expect(cuentaEnPlayers(ini("a", "EN_ESPERA") as never)).toBe(false);
    for (const e of ["APROBADA", "EN TIEMPO", "ATRASADO", "POR_DEFINIR", "PLAN_FUTURO", "CAMBIO_ESTRATEGIA"])
      expect(cuentaEnPlayers(ini("a", e) as never)).toBe(true);
  });

  it("el scope del CKU no incluye sus Iniciativas en espera (las de otro CKU tampoco se mezclan)", () => {
    const s = buildCkuScope("Javier Juarez", data([
      ini("i1", "APROBADA"), ini("i2", "EN_ESPERA"), ini("i3", "EN TIEMPO"), ini("i4", "EN_ESPERA", "Victoria Escobar"),
    ]));
    expect(s.ini.map((i) => i.id)).toEqual(["i1", "i3"]);
  });
});

describe("ckuDeEmail / esRolCku — un rol CKU ve solo lo suyo", () => {
  const directorio = [
    { name: "Javier Juarez", email: "Implementacion@c807.com" },
    { name: "Víctoria Escobar", email: "aduana85@c807.com" },   // con acento: el match de nombre lo ignora
    { name: "Daniela Alvarez", email: "pm3@c807.com" },          // está en el Directorio pero no es un player CKU
  ];

  it("liga el correo con su CKU sin importar mayúsculas ni espacios", () => {
    expect(ckuDeEmail(directorio, "  implementacion@C807.COM ")).toBe("Javier Juarez");
    expect(ckuDeEmail(directorio, "aduana85@c807.com")).toBe("Victoria Escobar");
  });

  it("devuelve el nombre canónico de PLAYER_CKUS (el que usan las listas y el scope)", () => {
    expect(PLAYER_CKUS).toContain(ckuDeEmail(directorio, "aduana85@c807.com"));
  });

  it("null si el correo es de alguien que no es un player, no está en el Directorio, o viene vacío", () => {
    expect(ckuDeEmail(directorio, "pm3@c807.com")).toBeNull();
    expect(ckuDeEmail(directorio, "desconocido@c807.com")).toBeNull();
    expect(ckuDeEmail(directorio, "")).toBeNull();
    expect(ckuDeEmail([], "aduana85@c807.com")).toBeNull();
  });

  it("esRolCku reconoce el rol por nombre (sin importar mayúsculas ni espacios)", () => {
    for (const r of ["CKU", "cku", " Cku "]) expect(esRolCku(r)).toBe(true);
    for (const r of ["PM", "Administrador", "CKU Senior", "", undefined]) expect(esRolCku(r)).toBe(false);
  });
});

// ── Filtro por mes ───────────────────────────────────────────────────────
import { cerradosDelMes, claveMesDe, etiquetaMesLargo, fechaCierrePml, mesDeActividad, mesesConActividades, mesesConPmlCerrados, mesesDelDropdown, pmlsDelMes, proyectosDelMes } from "@/lib/players";
import { buildBoardHealthMap, calcEntregaStatsCku, calcPmMetrics, calcReprocesoStatsPonderado, entregablesDelCku } from "@/lib/dashboard";
import type { ProjBoard, ProjItem, ProjSubitem, ReqItem } from "@/types";

describe("filtro por mes de los Players (cierre del entregable, o Limit Date de cada actividad)", () => {
  const f = (d: string) => new Date(`${d}T00:00:00`);
  const CKU = "Javier Juarez";
  /** Actividad a cargo del CKU: por defecto cerró a tiempo (entrega on-time; calidad 1). */
  const act = (id: string, deadline: string | null, extra: Partial<ProjSubitem> = {}) =>
    ({ id, name: id, status: "Done", responsible: CKU, deadline: deadline ? f(deadline) : null,
      actualEnd: deadline ? f(deadline) : null, newLimitDate: null, entrega: "on-time", ...extra }) as unknown as ProjSubitem;
  const item = (id: string, subs: ProjSubitem[]) =>
    ({ id, boardId: "b1", boardName: "PM-001 | Demo", grupo: "Launch | Lanzamiento", name: `Item ${id}`, status: "Working on it",
      responsible: CKU, resp: "", pm: CKU, entrega: null, deadline: null, subitems: subs }) as unknown as ProjItem;

  // Septiembre: 2 a tiempo · Octubre: 1 a tiempo y 1 tarde (cerró tarde y sin nueva fecha → calidad 0)
  const sep1 = act("s1", "2026-09-10"), sep2 = act("s2", "2026-09-20");
  const oct1 = act("o1", "2026-10-05");
  const oct2 = act("o2", "2026-10-15", { actualEnd: f("2026-10-25"), entrega: "late" });
  const proj = [item("i1", [sep1, sep2, oct1, oct2])];

  it("claveMesDe y etiquetaMesLargo", () => {
    expect(claveMesDe(f("2026-10-31"))).toBe("2026-10");
    expect(claveMesDe(f("2026-01-01"))).toBe("2026-01");
    expect(etiquetaMesLargo("2026-10")).toBe("Octubre 2026");
    expect(etiquetaMesLargo("2026-12")).toBe("Diciembre 2026");
    expect(etiquetaMesLargo("raro")).toBe("raro");
  });

  describe("mesesConActividades", () => {
    it("solo los meses con algo que medir, en orden cronológico", () => {
      const pendiente = act("f1", "2026-12-01", { status: "Future Steps", actualEnd: null, entrega: null });   // aún no se mide
      const enCurso = act("w1", "2026-11-10", { status: "Working on it", actualEnd: null, entrega: null });    // en curso: solo cuenta lo completado → no se mide
      expect(mesesConActividades([item("m", [oct1, pendiente, sep1, enCurso])])).toEqual(["2026-09", "2026-10"]);
    });

    it("una actividad sin Limit Date no pertenece a ningún mes", () => {
      expect(mesesConActividades([item("m", [act("x", null, { entrega: "on-time" })])])).toEqual([]);
    });

    it("una actividad con New Limit Date se mide (calidad 0) en el mes de su Limit Date original", () => {
      const movida = act("m1", "2026-08-12", { status: "Future Steps", actualEnd: null, entrega: null, newLimitDate: f("2026-12-01") });
      expect(mesesConActividades([item("m", [movida])])).toEqual(["2026-08"]);
    });
  });

  describe("mesesDelDropdown", () => {
    const pendienteDic = act("f1", "2026-12-10", { status: "Future Steps", actualEnd: null, entrega: null });

    it("el mes en curso sale siempre, aunque aún no tenga nada cerrado, en orden cronológico", () => {
      expect(mesesDelDropdown([item("m", [oct1, sep1, pendienteDic])], "2026-12")).toEqual(["2026-09", "2026-10", "2026-12"]);
      expect(mesesDelDropdown([], "2026-12")).toEqual(["2026-12"]);
    });

    it("si el mes en curso ya tiene algo medible no se repite", () => {
      expect(mesesDelDropdown([item("m", [sep1, oct1])], "2026-10")).toEqual(["2026-09", "2026-10"]);
    });

    it("los demás meses siguen la regla de siempre (solo con algo medible)", () => {
      expect(mesesDelDropdown([item("m", [sep1, pendienteDic])], "2026-11")).toEqual(["2026-09", "2026-11"]);
    });
  });

  describe("proyectosDelMes", () => {
    it("sin mes devuelve el mismo arreglo", () => {
      expect(proyectosDelMes(proj, null)).toBe(proj);
    });

    it("deja en cada item solo las actividades cuyo Limit Date cae en el mes, sin tocar el original", () => {
      const oct = proyectosDelMes(proj, "2026-10");
      expect(oct[0].subitems.map((s) => s.id)).toEqual(["o1", "o2"]);
      expect(proj[0].subitems).toHaveLength(4);
    });

    it("conserva los items aunque se queden sin actividades (la plantilla del board se decide con ellos) y descarta las actividades sin Limit Date", () => {
      const conSinFecha = [item("i1", [sep1, act("sf", null)]), item("i2", [])];
      const oct = proyectosDelMes(conSinFecha, "2026-10");
      expect(oct.map((p) => p.id)).toEqual(["i1", "i2"]);
      expect(oct[0].subitems).toEqual([]);
      expect(proyectosDelMes(conSinFecha, "2026-09")[0].subitems.map((s) => s.id)).toEqual(["s1"]);
    });

    it("no cambia la plantilla del board: un item 'Desarrollo por iteraciones' sin actividades en el mes sigue haciéndolo de plantilla vieja", () => {
      const vieja = { ...item("v", [act("v1", "2026-09-10")]), name: "Desarrollo por iteraciones (Hitos) / Entrega CKU" } as ProjItem;
      expect(entregablesDelCku(proyectosDelMes([vieja, item("n", [act("n1", "2026-10-05")])], "2026-10"), CKU)).toEqual([]);
    });
  });

  describe("entregable cerrado: sus actividades cuentan en el mes de su cierre (End Date)", () => {
    // Cerró el 1-dic con actividades de oct y nov: todas se miden en diciembre, no en su mes de Limit Date.
    const cerrado = { ...item("c", [act("c1", "2026-10-30"), act("c2", "2026-11-25"), act("c3", "2026-12-01")]), status: "Done", endDate: f("2026-12-01") } as ProjItem;

    it("mesDeActividad: cerrado → mes del End Date; abierto → mes del Limit Date; sin ninguno → null", () => {
      expect(mesDeActividad(cerrado, cerrado.subitems[0])).toBe("2026-12");
      expect(mesDeActividad(item("a", []), act("a1", "2026-10-05"))).toBe("2026-10");
      expect(mesDeActividad(item("a", []), act("a2", null))).toBeNull();
      // Done sin End Date no tiene mes de cierre: cuenta por su Limit Date.
      expect(mesDeActividad({ ...cerrado, endDate: null } as ProjItem, cerrado.subitems[0])).toBe("2026-10");
    });

    it("proyectosDelMes: todas sus actividades van a diciembre y ninguna a octubre/noviembre", () => {
      expect(proyectosDelMes([cerrado], "2026-12")[0].subitems.map((s) => s.id)).toEqual(["c1", "c2", "c3"]);
      expect(proyectosDelMes([cerrado], "2026-11")[0].subitems).toEqual([]);
      expect(proyectosDelMes([cerrado], "2026-10")[0].subitems).toEqual([]);
    });

    it("un entregable abierto sigue por el Limit Date de cada actividad", () => {
      const abierto = item("o", [act("o1", "2026-10-30"), act("o2", "2026-11-25")]);
      expect(proyectosDelMes([abierto], "2026-11")[0].subitems.map((s) => s.id)).toEqual(["o2"]);
    });

    it("el dropdown ofrece diciembre por el cierre aunque ninguna actividad venciera en diciembre", () => {
      const soloViejas = { ...item("c", [act("c1", "2026-10-30")]), status: "Done", endDate: f("2026-12-01") } as ProjItem;
      expect(mesesConActividades([soloViejas])).toEqual(["2026-12"]);
    });
  });

  describe("recalcula Cumplimiento, Calidad y el Player con las actividades del mes", () => {
    it("Cumplimiento y Calidad de Proyectos salen del mes elegido", () => {
      const cumpl = (mes: string | null) => calcEntregaStatsCku(CKU, [], proyectosDelMes(proj, mes), {});
      const calid = (mes: string | null) => calcReprocesoStatsPonderado(CKU, [], proyectosDelMes(proj, mes), {});
      expect(cumpl(null).pct).toBe(75);          // 3 de 4 a tiempo
      expect(cumpl("2026-09").pct).toBe(100);    // 2 de 2
      expect(cumpl("2026-10").pct).toBe(50);     // 1 de 2
      expect(calid(null).pct).toBe(75);
      expect(calid("2026-09").pct).toBe(100);
      expect(calid("2026-10").pct).toBe(50);
      expect(cumpl("2026-11").pct).toBeNull();   // sin actividades ese mes: Proyectos no pesa
    });

    it("el Player cambia con el mes, y lo que no depende de las actividades (EVM, NPS, Beneficio) se queda igual", () => {
      const boards = [{ id: "b1", name: "PM-001 | Demo", pm: CKU }] as ProjBoard[];
      const bhm = buildBoardHealthMap(proj, boards, {});
      const row = (mes: string | null) =>
        calcPmMetrics(CKU, [], [], proyectosDelMes(proj, mes), boards, bhm, new Map(), [], {}, {}, undefined, {}, {}, true);
      const sep = row("2026-09"), oct = row("2026-10");
      expect(sep.entPct).toBe(100);
      expect(oct.entPct).toBe(50);
      expect(sep.reprocesoPct).toBe(100);
      expect(oct.reprocesoPct).toBe(50);
      expect(sep.kpi.score).toBeGreaterThan(oct.kpi.score);
      expect(sep.evmPct).toBe(oct.evmPct);
      expect(sep.nps).toEqual(oct.nps);
      expect(sep.benefit).toBe(oct.benefit);
    });
  });

  describe("PML: cuentan solo en el mes en que se cerraron (R Done)", () => {
    /** PML del CKU: `cierre` = R Done (fecha real de la fase Cierre ROI); por defecto entregado a tiempo y CERRADO. */
    const pml = (id: string, cierre: string | null, extra: Partial<ReqItem> = {}) =>
      ({ id, name: `PML ${id}`, grupo: "Cerrados", pm: CKU, cku: CKU, estado: "CERRADO",
        onTime: { verdict: cierre ? "on-time" : "n/a", deliveryPhase: cierre ? "Cierre ROI" : null, slipDays: 0,
          phases: [{ name: "Desarrollo", actual: f("2026-01-05"), target: null, late: false, slipDays: 0 },
            ...(cierre ? [{ name: "Cierre ROI", actual: f(cierre), target: f(cierre), late: false, slipDays: 0 }] : [])] },
        ...extra }) as unknown as ReqItem;
    const pSep = pml("p1", "2026-09-15");
    const pOctTarde = pml("p2", "2026-10-20", { onTime: { ...pml("x", "2026-10-20").onTime, verdict: "late" } });
    const pSinCierre = pml("p3", null);
    const pmls = [pSep, pOctTarde, pSinCierre];

    it("fechaCierrePml es el R Done (fase Cierre ROI), no otra fase", () => {
      expect(fechaCierrePml(pSep)).toEqual(f("2026-09-15"));
      expect(fechaCierrePml(pSinCierre)).toBeNull();
    });

    it("pmlsDelMes: sin mes, todos (mismo arreglo); con mes, solo los cerrados ese mes; sin R Done, ninguno", () => {
      expect(pmlsDelMes(pmls, null)).toBe(pmls);
      expect(pmlsDelMes(pmls, "2026-09").map((r) => r.id)).toEqual(["p1"]);
      expect(pmlsDelMes(pmls, "2026-10").map((r) => r.id)).toEqual(["p2"]);
      expect(pmlsDelMes(pmls, "2026-12")).toEqual([]);
    });

    it("el dropdown ofrece los meses con PML cerrados, aunque no tengan actividades", () => {
      expect(mesesConPmlCerrados(pmls)).toEqual(["2026-09", "2026-10"]);
      expect(mesesDelDropdown([], "2026-12", [pOctTarde])).toEqual(["2026-10", "2026-12"]);
    });

    it("cerradosDelMes: entregables Done con End Date en el mes (aunque sus actividades sean de otro mes) y PML CERRADOS con R Done en el mes", () => {
      const cerradoDic = { ...item("e1", [act("a1", "2026-11-10")]), status: "Done", endDate: f("2026-12-03"), name: "Entregable cerrado" } as ProjItem;
      const sinCerrar = { ...item("e2", [act("a2", "2026-12-05")]), status: "Working on it", endDate: f("2026-12-01") } as ProjItem;
      const otroMes = { ...item("e3", [act("a3", "2026-12-05")]), status: "Done", endDate: f("2026-11-30") } as ProjItem;
      const sinEndDate = { ...item("e4", [act("a4", "2026-12-05")]), status: "Done", endDate: null } as ProjItem;
      const pmlDic = pml("p9", "2026-12-02");
      const pmlNoCerrado = pml("p10", "2026-12-04", { estado: "EN PROCESO" });
      const r = cerradosDelMes([cerradoDic, sinCerrar, otroMes, sinEndDate], [pmlDic, pmlNoCerrado, pSep], CKU, "2026-12");
      expect(r.map((c) => [c.tipo, c.id])).toEqual([["pml", "p9"], ["entregable", "e1"]]);   // por fecha de cierre
      expect(r[1]).toMatchObject({ nombre: "Entregable cerrado", origen: "PM-001 | Demo", cierre: f("2026-12-03") });
      expect(cerradosDelMes([cerradoDic], [], "Otra Persona", "2026-12")).toEqual([]);         // solo lo del CKU
    });

    it("con un mes elegido el PML solo pesa en su mes; EVM y Beneficio siguen con todos los PML", () => {
      const boards = [{ id: "b1", name: "PM-001 | Demo", pm: CKU }] as ProjBoard[];
      const bhm = buildBoardHealthMap(proj, boards, {});
      const row = (mes: string | null) =>
        calcPmMetrics(CKU, [], pmls, proyectosDelMes(proj, mes), boards, bhm, new Map(), [], {}, {}, undefined, {}, {}, true,
          undefined, {}, undefined, pmlsDelMes(pmls, mes));
      // Sep: 2 actividades a tiempo + el PML de sep a tiempo. Oct: 1 de 2 actividades + el PML de oct tarde.
      expect(row("2026-09").entTotal).toBe(3);
      expect(row("2026-09").entOn).toBe(3);
      expect(row("2026-10").entTotal).toBe(3);
      expect(row("2026-10").entOn).toBe(1);
      // Sin el filtro (como antes), los 2 PML con veredicto contaban en cualquier mes.
      const antes = calcPmMetrics(CKU, [], pmls, proyectosDelMes(proj, "2026-09"), boards, bhm, new Map(), [], {}, {}, undefined, {}, {}, true);
      expect(antes.entTotal).toBe(4);
      // Diciembre: nada cerrado → sin dato, no 100%.
      expect(row("2026-12").entPct).toBeNull();
      expect(row("2026-12").reprocesoPct).toBeNull();
      expect(row("2026-09").evmPct).toBe(row("2026-12").evmPct);
      expect(row("2026-09").benefit).toBe(row("2026-12").benefit);
    });
  });
});

describe("encuesta NPS creada por el CKU (/players): cuenta en su Player y en ningún otro NPS", () => {
  // Respuesta de la encuesta de CKU: su dueño en `cku`, sin PML/proyecto (reqId vacío) y otras preguntas.
  const cku = (dueno: string, nps: number, extra: object = {}) =>
    rec({ pm: "", reqId: "", cku: dueno, ckuEncuesta: true, answers: { nps, mejora: "más tiempo", G1: "De acuerdo" }, ...extra });
  const base = { ini: [], proj: [], projBoards: [], req: [] } as never as Parameters<typeof buildCkuScope>[1];

  it("entra al scope de su CKU aunque no dependa de un PML", () => {
    const s = buildCkuScope("Javier Juarez", { ...base, npsRecords: [cku("Javier Juarez", 10), cku("Victoria Escobar", 3)] });
    expect(s.npsRecords).toHaveLength(1);
    expect(calcNpsFromRecords(s.npsRecords, "Javier Juarez").nps).toBe(100);
  });
  it("no entra al NPS global ni al de un PM", () => {
    const records = [cku("Javier Juarez", 10), rec({ pm: "PM1", reqId: "r1" })];
    expect(calcNpsFromRecords(records).total).toBe(1);
    expect(calcNpsFromRecords(records, "PM1").total).toBe(1);
  });
  it("las invalidadas no cuentan", () => {
    const s = buildCkuScope("Javier Juarez", { ...base, npsRecords: [cku("Javier Juarez", 10), cku("Javier Juarez", 0, { invalidated: true })] });
    expect(calcNpsFromRecords(s.npsRecords, "Javier Juarez").total).toBe(1);
  });
  it("sus dimensiones y su respuesta abierta usan las preguntas del CKU", () => {
    const s = buildCkuScope("Javier Juarez", { ...base, npsRecords: [cku("Javier Juarez", 9)] });
    const r = calcNpsFromRecords(s.npsRecords, "Javier Juarez");
    expect(r.responses[0].reason).toBe("más tiempo");
    expect(r.questions[0].question).toMatch(/CKU me ayuda a entender/);
  });
});

describe("sameCku — una Iniciativa puede traer varios CKUs", () => {
  it("coincide con un solo CKU o con cualquiera de una lista", () => {
    expect(sameCku("Ana López", "ana lopez")).toBe(true);
    expect(sameCku("Ana López, Luis Pérez", "Luis Pérez")).toBe(true);
    expect(sameCku("Ana López, Luis Pérez", "Ana López")).toBe(true);
    expect(sameCku("Ana López, Luis Pérez", "Pedro")).toBe(false);
    expect(sameCku(undefined, "Ana")).toBe(false);
    expect(sameCku("", "")).toBe(true); // sin CKU ni búsqueda: igual que antes
  });
});
