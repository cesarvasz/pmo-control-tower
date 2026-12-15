import { describe, it, expect } from "vitest";
import type { DashboardData, ProjBoard, ReqItem } from "@/types";
import {
  armarInforme, ATASCO_SIN_MOTIVO, atascosAutomaticos, avanceDePml, boardDeAtascoAuto, diasDeLaSemana, diasDesde, esInformeValido, estadoNps,
  idAtascoAuto, indicadoresCriticos, itemVisibleEl, normalizarDatos, normalizarPlanAtasco, principalDe, proyectoBajoTitulo, quienInforma, resolverPrioridades,
  tendenciaDe, textoEstado, tieneDatoPrincipal, validarDatos, valorDeTexto, type ReunionItem,
} from "./reunionDiaria";
import { businessDays } from "./business";
import type { DelayRadarRow } from "./portfolioSummary";

const d = (s: string) => new Date(`${s}T00:00:00`);
const HOY = d("2026-11-25"); // miércoles

const vacio = {
  ini: [], req: [], proj: [], projBoards: [], projItemBaselines: {}, calMap: new Map(), clases: {},
  nps: { nps: null, promoters: 0, passives: 0, detractors: 0, total: 0, responses: [], questions: [], overallAvg: null },
  npsRecords: [], delayAttributions: {}, reprocesoAttributions: {}, ckuDelayAttributions: {}, ckuReprocesoAttributions: {},
  metodologiaCalifs: {}, atrasoDetalles: {}, boardAlcance: {}, onHold: {}, directorio: [],
} as unknown as DashboardData;

const item = <T extends ReunionItem["tipo"]>(tipo: T, datos: unknown, o: Partial<ReunionItem> = {}): ReunionItem<T> => ({
  id: `${tipo}-1`, tipo, datos: normalizarDatos(tipo, datos), orden: 0, cerradoAt: null, cerradoPor: null,
  creadoAt: d("2026-11-20").toISOString(), ...o,
}) as ReunionItem<T>;

describe("normalizarDatos / validarDatos", () => {
  it("recorta textos, ignora campos de otro tipo (y el Owner viejo de los atascos) y deja vacío lo que falta", () => {
    expect(normalizarDatos("atasco", { atasco: "  Falta acceso  ", desde: "2026-11-20", owner: "Luis", entregable: " PM-003-027 · Go Live ", extra: 1 })).toEqual({
      atasco: "Falta acceso", proyecto: "", entregable: "PM-003-027 · Go Live", desde: "2026-11-20", accion: "",
    });
  });

  it("prioridad: el avance se acota a 0–100, el enlace solo acepta proyecto o pml con id y ya no hay Próximo hito manual", () => {
    const p = normalizarDatos("prioridad", { titulo: "VOLT", avance: "130", enlace: { tipo: "proyecto", id: "b1" }, proximoHito: "viejo" });
    expect(p).toEqual({ titulo: "VOLT", owner: "", enlace: { tipo: "proyecto", id: "b1" }, estado: "", avance: 100, detalle: "" });
    expect(normalizarDatos("prioridad", { titulo: "x", avance: "", enlace: { tipo: "otro", id: "b1" } })).toMatchObject({ avance: null, enlace: null });
  });

  it("validarDatos exige el dato principal: la prioridad, título Y Proyecto/PML enlazado; el atasco, el atasco", () => {
    expect(() => validarDatos("prioridad", { titulo: "  " })).toThrow("reunion-diaria-datos-invalidos");
    expect(() => validarDatos("prioridad", { titulo: "VOLT" })).toThrow("reunion-diaria-datos-invalidos");
    expect(() => validarDatos("prioridad", { titulo: "VOLT", enlace: { tipo: "proyecto", id: "b1" } })).not.toThrow();
    expect(() => validarDatos("atasco", {})).toThrow("reunion-diaria-datos-invalidos");
    expect(() => validarDatos("atasco", { atasco: "Sin ambiente" })).not.toThrow();
    expect(tieneDatoPrincipal("prioridad", normalizarDatos("prioridad", { enlace: { tipo: "pml", id: "R1" } }))).toBe(false);
  });
});

describe("itemVisibleEl", () => {
  const creado = d("2026-11-20").toISOString();
  it("vivo desde que se creó; completado desaparece desde el día en que se completó (los días anteriores lo siguen mostrando)", () => {
    expect(itemVisibleEl({ creadoAt: creado, cerradoAt: null }, "2026-11-19")).toBe(false);
    expect(itemVisibleEl({ creadoAt: creado, cerradoAt: null }, "2026-11-25")).toBe(true);
    const completado = { creadoAt: creado, cerradoAt: new Date(2026, 10, 24, 10).toISOString() };
    expect(itemVisibleEl(completado, "2026-11-23")).toBe(true);
    expect(itemVisibleEl(completado, "2026-11-24")).toBe(false);
    expect(itemVisibleEl(completado, "2026-11-25")).toBe(false);
  });
});

describe("filas", () => {
  it("principalDe: el texto que identifica la fila según su tipo", () => {
    expect(principalDe(item("prioridad", { titulo: "VOLT" }))).toBe("VOLT");
    expect(principalDe(item("atasco", { atasco: "Sin acceso" }))).toBe("Sin acceso");
  });
});

describe("quién informa", () => {
  it("el backup del día si lo hay (y no es el mismo titular); si no, quien tiene la semana", () => {
    expect(quienInforma("Cesar Vasquez", "")).toEqual({ nombre: "Cesar Vasquez", cubreA: "" });
    expect(quienInforma("Cesar Vasquez", " Daniela Alvarez ")).toEqual({ nombre: "Daniela Alvarez", cubreA: "Cesar Vasquez" });
    expect(quienInforma("Cesar Vasquez", "Cesar Vasquez")).toEqual({ nombre: "Cesar Vasquez", cubreA: "" });
  });

  it("los días hábiles de la semana: lunes a viernes, aunque hoy sea miércoles", () => {
    const dias = diasDeLaSemana(HOY);
    expect(dias.map((x) => x.fecha)).toEqual(["2026-11-23", "2026-11-24", "2026-11-25", "2026-11-26", "2026-11-27"]);
    expect(dias.every((x) => !x.asueto)).toBe(true);
  });
});

describe("indicadores", () => {
  it("NPS con los colores de su tarjeta: ≥50 en meta, 0–49 en riesgo, negativo fuera de meta", () => {
    expect(estadoNps(50)).toBe("en-meta");
    expect(estadoNps(38)).toBe("en-riesgo");
    expect(estadoNps(-5)).toBe("fuera-de-meta");
    expect(estadoNps(null)).toBeNull();
  });

  it("sin datos: las 6 filas existen, sin estado inventado; VPA sin atrasos queda cumplido y sin la frase de pendientes", () => {
    const filas = indicadoresCriticos(vacio, null, HOY);
    expect(filas.map((f) => f.clave)).toEqual(["evm", "calidad", "cumplimiento", "nps", "beneficio", "vpa"]);
    expect(filas.find((f) => f.clave === "evm")).toMatchObject({ actual: "—", estado: null, cumple: null, afectan: [] });
    expect(filas.find((f) => f.clave === "vpa")).toMatchObject({ actual: "0", estado: "en-meta", cumple: true, sentido: "↓", detalle: "0 en tiempo · 0 hoy" });
  });

  it("Estado: Cumplido / Incumplido contra la meta (el color sigue siendo el del Control Tower); fotos viejas lo toman del color", () => {
    expect(textoEstado({ estado: "en-meta", cumple: true })).toBe("Cumplido");
    expect(textoEstado({ estado: "en-riesgo", cumple: false })).toBe("Incumplido");
    expect(textoEstado({ estado: null, cumple: null })).toBeNull();
    expect(textoEstado({ estado: "en-meta" })).toBe("Cumplido");
    expect(textoEstado({ estado: "fuera-de-meta" })).toBe("Incumplido");
  });

  it("Beneficio confirmado (ROI): meta a la fecha de la tarjeta Pipeline ($250k ÷ 12 × meses completos), su semáforo y la meta en el detalle", () => {
    const roi = (valor: number | null, hoy = HOY) => indicadoresCriticos(vacio, valor, hoy).find((f) => f.clave === "beneficio");
    // 25-nov: 10 meses completos (ene–oct) → $208,333
    expect(roi(null)).toMatchObject({
      meta: "$208,333", actual: "—", estado: null, cumple: null,
      detalle: "ROI confirmado · Meta a la fecha (10 meses) $208,333 · Meta anual $250,000",
    });
    expect(roi(108306)).toMatchObject({ meta: "$208,333", actual: "$108,306", estado: "en-riesgo", cumple: false }); // 52 %
    expect(roi(150000)).toMatchObject({ estado: "en-meta", cumple: false });        // 72 %: verde pero aún bajo la meta
    expect(roi(40000)?.estado).toBe("fuera-de-meta");   // 19 %
    expect(roi(250000)).toMatchObject({ estado: "fuera-de-meta", cumple: true });  // 120 %: rojo como la tarjeta
    expect(roi(100000, d("2026-02-10"))?.detalle).toContain("(1 mes) $20,833");
  });
});

describe("prioridades", () => {
  const req = (o: Partial<ReqItem>) => ({ id: "R1", name: "PML Uno", grupo: "Desarrollo", pm: "Luis", estado: "EN TIEMPO", deadline: d("2026-11-30"), vem: 0.97, phases: [], ...o }) as ReqItem;

  it("PML: % de fases cerradas (100 si está cerrado; sin fases, sin dato)", () => {
    const r = req({ phases: [
      { name: "Valuación", done: true }, { name: "Aprobación", done: true }, { name: "Desarrollo", done: false }, { name: "Operación", done: false },
    ] as ReqItem["phases"] });
    expect(avanceDePml(r)).toBe(50);
    expect(avanceDePml(req({ grupo: "Cerrados" }))).toBe(100);
    expect(avanceDePml(req({}))).toBeNull();
  });

  it("Owner = el PM de hoy del Proyecto/PML enlazado; Estado siempre el escrito (nunca la salud); el % escrito manda; enlace roto → lo guardado", () => {
    const data = {
      ...vacio,
      req: [req({ vem: 0.8, pm: "Luis Aguilar", phases: [{ name: "Desarrollo", done: false }] as ReqItem["phases"] })],
      projBoards: [{ id: "b1", name: "PM-007 | VOLT", pm: "Daniela Alvarez" } as ProjBoard],
    } as DashboardData;
    const filas = resolverPrioridades([
      item("prioridad", { titulo: "PML Uno", enlace: { tipo: "pml", id: "R1" }, owner: "PM viejo" }, { id: "b" }),
      item("prioridad", { titulo: "PML Uno", enlace: { tipo: "pml", id: "R1" }, estado: "At Risk", avance: 45, detalle: "Escalar con TI" }, { id: "b2" }),
      item("prioridad", { titulo: "VOLT", enlace: { tipo: "proyecto", id: "b1" }, estado: "En curso" }, { id: "p" }),
      item("prioridad", { titulo: "Viejo", enlace: { tipo: "proyecto", id: "nope" }, owner: "WC", estado: "Bloqueado", avance: 30 }, { id: "c" }),
    ], data);
    // EVM del PML al 80 % (Off Track), pero el Estado de la prioridad es solo el que se eligió.
    expect(filas[0]).toMatchObject({ owner: "Luis Aguilar", estado: "", avance: 0, automatica: true, avanceAuto: true, enlaceRoto: false });
    expect(filas[1]).toMatchObject({ owner: "Luis Aguilar", estado: "At Risk", avance: 45, avanceAuto: false, detalle: "Escalar con TI" });
    expect(filas[2]).toMatchObject({ owner: "Daniela Alvarez", estado: "En curso", automatica: true });
    expect(filas[3]).toMatchObject({ owner: "WC", estado: "Bloqueado", avance: 30, automatica: false, enlaceRoto: true });
    expect(filas[0]).not.toHaveProperty("proximoHito");
  });

  it("debajo del título: los entregables atrasados del Proyecto enlazado (los del Radar de Atascos); un PML o sin enlace, ninguno", () => {
    const data = {
      ...vacio,
      req: [req({ pm: "Luis Aguilar" })],
      projBoards: [{ id: "b1", name: "PM-007 | VOLT", pm: "Daniela Alvarez" } as ProjBoard, { id: "b2", name: "PM-008 | Duca", pm: "Ana" } as ProjBoard],
    } as DashboardData;
    const radar = [{
      boardId: "b1",
      atrasados: [{ id: "x1", codigo: "PM-007-012", nombre: "Pruebas UAT", dias: 9 }, { id: "x2", codigo: "", nombre: "Manual", dias: 2 }],
    }] as DelayRadarRow[];
    const filas = resolverPrioridades([
      item("prioridad", { titulo: "VOLT", enlace: { tipo: "proyecto", id: "b1" } }, { id: "p1" }),
      item("prioridad", { titulo: "Duca", enlace: { tipo: "proyecto", id: "b2" } }, { id: "p2" }),
      item("prioridad", { titulo: "PML Uno", enlace: { tipo: "pml", id: "R1" } }, { id: "p3" }),
      item("prioridad", { titulo: "Viejo", enlace: { tipo: "proyecto", id: "nope" } }, { id: "p4" }),
    ], data, radar);
    expect(filas[0].atrasados).toEqual([{ codigo: "PM-007-012", nombre: "Pruebas UAT" }, { codigo: "", nombre: "Manual" }]);
    expect(filas.slice(1).map((f) => f.atrasados)).toEqual([[], [], []]);
  });

  it("bajo el título va el Proyecto/PML enlazado cuando el título es otro texto; si el título ya lo nombra, no se repite", () => {
    const data = {
      ...vacio,
      req: [req({ pm: "Luis Aguilar", name: "Reclamos" })],
      projBoards: [{ id: "b1", name: "PM-022 | Legacy - Prov", pm: "Daniela Alvarez" } as ProjBoard],
    } as DashboardData;
    const filas = resolverPrioridades([
      item("prioridad", { titulo: "Definición de migración y fecha para documentos históricos", enlace: { tipo: "proyecto", id: "b1" } }, { id: "p1" }),
      item("prioridad", { titulo: "PM-022 Legacy - Prov 💦", enlace: { tipo: "proyecto", id: "b1" } }, { id: "p2" }),
      item("prioridad", { titulo: "Revisar el caso", enlace: { tipo: "pml", id: "R1" } }, { id: "p3" }),
      item("prioridad", { titulo: "Viejo", enlace: { tipo: "proyecto", id: "nope" } }, { id: "p4" }),
    ], data);
    expect(filas.map((f) => f.proyecto)).toEqual(["PM-022 · Legacy - Prov", null, "PML · Reclamos", null]);
  });

  it("proyectoBajoTitulo: sin importar mayúsculas ni tildes; sin etiqueta o sin enlace, nada", () => {
    expect(proyectoBajoTitulo("migración PM-022", "PM-022 · X", "pm-022")).toBeNull();
    expect(proyectoBajoTitulo("Gestión de calidad", "PML · Gestion de Calidad", "gestion de calidad")).toBeNull();
    expect(proyectoBajoTitulo("Otro texto", "PM-022 · X", "PM-022")).toBe("PM-022 · X");
    expect(proyectoBajoTitulo("Otro texto", "", "")).toBeNull();
  });
});

describe("atascos", () => {
  it("días hábiles desde la fecha «Desde» (0 si es hoy o futura; null sin fecha)", () => {
    expect(diasDesde(d("2026-11-20"), HOY)).toBe(businessDays(d("2026-11-20"), HOY, true));
    expect(diasDesde(HOY, HOY)).toBe(0);
    expect(diasDesde(null, HOY)).toBeNull();
  });

  const fila = (o: Partial<DelayRadarRow>): DelayRadarRow => ({
    boardId: "b1", code: "PM-007", name: "VOLT", diasAtraso: 4, responsable: "Desarrollo", actionItem: "Destrabar con Desarrollo",
    entregable: "Pruebas UAT", entregableId: "PM-007-012", motivo: "", owner: "", rolesEntregable: ["Sin asignar"],
    desde: d("2026-11-20"), nAtrasos: 1, atrasados: [], ...o,
  });

  it("automático: Plan de Acción sugerido por la app mientras el PMO no escriba uno", () => {
    const [conMotivo, sinMotivo] = atascosAutomaticos(vacio, HOY, [
      fila({ motivo: "Sin ambiente de QA", rolesEntregable: ["Desarrollo", "CKU"] }),
      fila({ boardId: "b2", code: "PM-010" }),
    ]);
    expect(conMotivo).toMatchObject({
      id: "auto:b1", origen: "auto", atasco: "Sin ambiente de QA", proyecto: "PM-007",
      accion: "Quitar el atasco · Desarrollo / CKU", accionAuto: "Quitar el atasco · Desarrollo / CKU",
    });
    expect(sinMotivo).toMatchObject({ atasco: ATASCO_SIN_MOTIVO, accion: "Destrabar con Desarrollo", accionAuto: "Destrabar con Desarrollo" });
  });

  it("automático: el Plan de Acción escrito manda (por proyecto); vacío vuelve al sugerido", () => {
    const radar = [fila({ motivo: "Sin ambiente" }), fila({ boardId: "b2", code: "PM-010" })];
    const [a, b] = atascosAutomaticos(vacio, HOY, radar, { b1: "  Escalar con TI · Luis Aguilar · 05/12  ", b2: "   " });
    expect(a.accion).toBe("Escalar con TI · Luis Aguilar · 05/12");
    expect(a.accionAuto).toBe("Quitar el atasco · Sin asignar");
    expect(b.accion).toBe("Destrabar con Desarrollo");
  });

  it("armarInforme pasa los planes a los atascos automáticos", () => {
    // Sin proyectos en los datos no hay Radar: los planes no inventan filas.
    const inf = armarInforme({
      data: vacio, confirmacionRoi: null, fecha: "2026-11-25", informa: "", buenasNoticias: "", items: [], planesAtasco: { b1: "Plan" }, hoy: HOY,
    });
    expect(inf.atascos).toEqual([]);
  });

  it("id de la fila automática ↔ su proyecto; el plan se recorta a 2000", () => {
    expect(idAtascoAuto("18291")).toBe("auto:18291");
    expect(boardDeAtascoAuto("auto:18291")).toBe("18291");
    expect(boardDeAtascoAuto("auto:")).toBeNull();
    expect(boardDeAtascoAuto("3f2a-uuid")).toBeNull();
    expect(normalizarPlanAtasco("  x  ")).toBe("x");
    expect(normalizarPlanAtasco(5)).toBe("");
    expect(normalizarPlanAtasco("a".repeat(2500))).toHaveLength(2000);
  });
});

describe("informe", () => {
  it("armarInforme junta todo y queda válido para guardarse como foto del día", () => {
    const inf = armarInforme({
      data: vacio, confirmacionRoi: null, fecha: "2026-11-25", informa: "Daniela Alvarez", informaCubreA: "Cesar Vasquez",
      buenasNoticias: "Salió POC", hoy: HOY, ahora: HOY,
      items: [
        item("prioridad", { titulo: "VOLT" }, { id: "p1", orden: 2 }),
        item("prioridad", { titulo: "Duca 2.0" }, { id: "p2", orden: 1 }),
        item("prioridad", { titulo: "Quitada" }, { id: "p3", cerradoAt: HOY.toISOString() }),
        item("atasco", { atasco: "Sin ambiente", proyecto: "PM-010", entregable: "PM-010-004 · Ambiente QA", desde: "2026-11-20" }, { id: "a1" }),
        item("atasco", { atasco: "Resuelto hoy" }, { id: "a2", cerradoAt: HOY.toISOString() }),
      ],
    });
    expect(inf).toMatchObject({ informa: "Daniela Alvarez", informaCubreA: "Cesar Vasquez", buenasNoticias: "Salió POC" });
    // por orden; lo completado hoy ya no sale en ninguna tabla
    expect(inf.prioridades.map((p) => p.titulo)).toEqual(["Duca 2.0", "VOLT"]);
    expect(inf.atascos).toHaveLength(1);
    expect(inf.atascos[0]).toMatchObject({
      origen: "manual", proyecto: "PM-010", entregable: "PM-010-004 · Ambiente QA", dias: businessDays(d("2026-11-20"), HOY, true),
    });
    expect(inf.atascos[0]).not.toHaveProperty("owner");
    expect(inf.atascos[0]).not.toHaveProperty("desde");
    expect(esInformeValido(JSON.parse(JSON.stringify(inf)), "2026-11-25")).toBe(true);
    expect(esInformeValido(inf, "2026-11-24")).toBe(false);
    expect(esInformeValido({ version: 1 }, "2026-11-25")).toBe(false);
  });

  it("una foto vieja (con «Necesito ayuda» y sin informaCubreA) sigue siendo válida", () => {
    const vieja = {
      version: 1, fecha: "2026-11-25", informa: "", buenasNoticias: "", buenasNoticiasDa: "", indicadores: [], prioridades: [],
      atascos: [], ayuda: [], cerradosRecientes: [], generadoAt: HOY.toISOString(),
    };
    expect(esInformeValido(vieja, "2026-11-25")).toBe(true);
  });
});

describe("Tendencia de los indicadores contra la reunión anterior", () => {
  it("valorDeTexto lee los formatos de la hoja", () => {
    expect(valorDeTexto("85%")).toBe(85);
    expect(valorDeTexto("85.5%")).toBe(85.5);
    expect(valorDeTexto("$12,345")).toBe(12345);
    expect(valorDeTexto("-5")).toBe(-5);
    expect(valorDeTexto("3")).toBe(3);
    expect(valorDeTexto("—")).toBeNull();
    expect(valorDeTexto("")).toBeNull();
  });

  it("sube / baja / igual, y si el cambio es para bien según el sentido", () => {
    expect(tendenciaDe({ actual: "90%", sentido: "↑" }, "85%")).toEqual({ dir: "sube", favorable: true, previo: "85%" });
    expect(tendenciaDe({ actual: "80%", sentido: "↑" }, "85%")).toEqual({ dir: "baja", favorable: false, previo: "85%" });
    expect(tendenciaDe({ actual: "85%", sentido: "↑" }, "85%")).toEqual({ dir: "igual", favorable: null, previo: "85%" });
  });

  it("en un indicador donde menos es mejor (VPA atrasadas), bajar es favorable y subir no", () => {
    expect(tendenciaDe({ actual: "2", sentido: "↓" }, "5")).toMatchObject({ dir: "baja", favorable: true });
    expect(tendenciaDe({ actual: "6", sentido: "↓" }, "5")).toMatchObject({ dir: "sube", favorable: false });
  });

  it("sin valor previo o sin dato en alguno de los dos, no hay tendencia", () => {
    expect(tendenciaDe({ actual: "90%", sentido: "↑" }, undefined)).toBeNull();
    expect(tendenciaDe({ actual: "—", sentido: "↑" }, "85%")).toBeNull();
    expect(tendenciaDe({ actual: "90%", sentido: "↑" }, "—")).toBeNull();
  });
});
