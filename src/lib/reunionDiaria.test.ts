import { describe, it, expect } from "vitest";
import type { DashboardData, ReqItem } from "@/types";
import {
  armarInforme, datosDePml, diasDeLaSemana, diasDesde, esInformeValido, estadoNps, historialCompletados, iniciales,
  indicadoresCriticos, itemVisibleEl, normalizarDatos, principalDe, quienInforma, resolverPrioridades, textoEstado,
  validarDatos, type ReunionItem,
} from "./reunionDiaria";
import { businessDays } from "./business";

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
  it("recorta textos, ignora campos de otro tipo y deja vacío lo que falta", () => {
    expect(normalizarDatos("atasco", { atasco: "  Falta acceso  ", desde: "2026-11-20", extra: 1 })).toEqual({
      atasco: "Falta acceso", proyecto: "", owner: "", desde: "2026-11-20", accion: "",
    });
  });

  it("prioridad: el avance se acota a 0–100, el enlace solo acepta proyecto o pml con id y ya no hay Próximo hito manual", () => {
    const p = normalizarDatos("prioridad", { titulo: "VOLT", avance: "130", enlace: { tipo: "proyecto", id: "b1" }, proximoHito: "viejo" });
    expect(p).toEqual({ titulo: "VOLT", owner: "", enlace: { tipo: "proyecto", id: "b1" }, estado: "", avance: 100, detalle: "" });
    expect(normalizarDatos("prioridad", { titulo: "x", avance: "", enlace: { tipo: "otro", id: "b1" } })).toMatchObject({ avance: null, enlace: null });
  });

  it("validarDatos exige el campo principal de cada tipo", () => {
    expect(() => validarDatos("prioridad", { titulo: "  " })).toThrow("reunion-diaria-datos-invalidos");
    expect(() => validarDatos("atasco", {})).toThrow("reunion-diaria-datos-invalidos");
    expect(() => validarDatos("atasco", { atasco: "Sin ambiente" })).not.toThrow();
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

describe("historialCompletados", () => {
  it("solo lo completado, lo más reciente arriba, con los días hábiles en que estuvo en la lista (alta y cierre incluidos)", () => {
    const filas = historialCompletados([
      // viernes 20 → martes 24: vie, lun, mar = 3 días hábiles
      item("atasco", { atasco: "Sin ambiente", proyecto: "PM-010", owner: "Luis" }, {
        id: "a", cerradoAt: new Date(2026, 10, 24, 9).toISOString(), cerradoPor: "pmo@c807.com",
      }),
      // agregada y completada el mismo día → 1 día
      item("prioridad", { titulo: "Pruebas LA", owner: "Ana" }, {
        id: "h", creadoAt: new Date(2026, 10, 25, 8).toISOString(), cerradoAt: new Date(2026, 10, 25, 11).toISOString(),
      }),
      item("prioridad", { titulo: "Sigue viva" }, { id: "p" }),
    ]);
    expect(filas.map((f) => f.id)).toEqual(["h", "a"]);
    expect(filas[1]).toMatchObject({
      tipoTxt: "Atasco", texto: "Sin ambiente", contexto: "PM-010 · Luis", agregado: "20/11/2026", completado: "24/11/2026",
      diasEnLista: 3, cerradoPor: "pmo@c807.com",
    });
    expect(filas[0]).toMatchObject({ tipoTxt: "Prioridad", contexto: "Ana", agregado: "25/11/2026", completado: "25/11/2026", diasEnLista: 1, cerradoPor: "" });
  });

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

  it("Estado: Cumplido / Incumplió contra la meta (el color sigue siendo el del Control Tower); fotos viejas lo toman del color", () => {
    expect(textoEstado({ estado: "en-meta", cumple: true })).toBe("Cumplido");
    expect(textoEstado({ estado: "en-riesgo", cumple: false })).toBe("Incumplió");
    expect(textoEstado({ estado: null, cumple: null })).toBeNull();
    expect(textoEstado({ estado: "en-meta" })).toBe("Cumplido");
    expect(textoEstado({ estado: "fuera-de-meta" })).toBe("Incumplió");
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

  it("PML: salud por su EVM, % de fases cerradas y la próxima fase sin cerrar", () => {
    const r = req({ phases: [
      { name: "Valuación", done: true }, { name: "Aprobación", done: true }, { name: "Desarrollo", done: false }, { name: "Operación", done: false },
    ] as ReqItem["phases"] });
    expect(datosDePml(r)).toEqual({ estado: "On Track", avance: 50, proximoHito: "Desarrollo · 30/11" });
    expect(datosDePml(req({ grupo: "Cerrados" }))).toMatchObject({ estado: "Cerrado", avance: 100 });
  });

  it("sin enlace usa lo manual; con enlace, lo escrito a mano (Estado, %) manda y lo vacío sale del PML; enlace roto → manual", () => {
    const data = { ...vacio, req: [req({ vem: 0.8, phases: [{ name: "Desarrollo", done: false }] as ReqItem["phases"] })] } as DashboardData;
    const filas = resolverPrioridades([
      item("prioridad", { titulo: "Ticket decimales", owner: "WC", estado: "En curso", avance: 30, detalle: "Ticket 67595" }, { id: "a" }),
      item("prioridad", { titulo: "PML Uno", enlace: { tipo: "pml", id: "R1" } }, { id: "b" }),
      item("prioridad", { titulo: "PML Uno", enlace: { tipo: "pml", id: "R1" }, estado: "At Risk", avance: 45 }, { id: "b2" }),
      item("prioridad", { titulo: "Viejo", enlace: { tipo: "proyecto", id: "nope" }, estado: "Manual" }, { id: "c" }),
    ], data);
    expect(filas[0]).toMatchObject({ titulo: "Ticket decimales", estado: "En curso", avance: 30, proximoHito: "", automatica: false, enlaceRoto: false });
    expect(filas[1]).toMatchObject({ estado: "Off Track", avance: 0, proximoHito: "Desarrollo · 30/11", automatica: true, estadoAuto: true, avanceAuto: true });
    expect(filas[2]).toMatchObject({ estado: "At Risk", avance: 45, proximoHito: "Desarrollo · 30/11", automatica: true, estadoAuto: false, avanceAuto: false });
    expect(filas[3]).toMatchObject({ estado: "Manual", automatica: false, enlaceRoto: true });
  });
});

describe("atascos", () => {
  it("días hábiles desde la fecha «Desde» (0 si es hoy o futura; null sin fecha)", () => {
    expect(diasDesde(d("2026-11-20"), HOY)).toBe(businessDays(d("2026-11-20"), HOY, true));
    expect(diasDesde(HOY, HOY)).toBe(0);
    expect(diasDesde(null, HOY)).toBeNull();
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
        item("atasco", { atasco: "Sin ambiente", desde: "2026-11-20" }, { id: "a1" }),
        item("atasco", { atasco: "Resuelto hoy" }, { id: "a2", cerradoAt: HOY.toISOString() }),
      ],
    });
    expect(inf).toMatchObject({ informa: "Daniela Alvarez", informaCubreA: "Cesar Vasquez", buenasNoticias: "Salió POC" });
    // por orden; lo completado hoy ya no sale en ninguna tabla
    expect(inf.prioridades.map((p) => p.titulo)).toEqual(["Duca 2.0", "VOLT"]);
    expect(inf.atascos).toHaveLength(1);
    expect(inf.atascos[0]).toMatchObject({ origen: "manual", desde: "20/11/2026" });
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

  it("iniciales para la columna Owner", () => {
    expect(iniciales("Daniela Alvarez")).toBe("DA");
    expect(iniciales("DA")).toBe("DA");
    expect(iniciales("  ")).toBe("");
  });
});
