import { describe, it, expect } from "vitest";
import type { DashboardData, ProjBoard, ProjItem, ProjSubitem, ReqItem } from "@/types";
import {
  armarInforme, ayudaDelDia, datosDePml, diasDesde, esInformeValido, estadoNps, historialCompletados, iniciales,
  indicadoresCriticos, itemVisibleEl, logrosRecientes, normalizarDatos, principalDe, resolverPrioridades, validarDatos,
  type ReunionItem,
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

  it("prioridad: el avance se acota a 0–100 y el enlace solo acepta proyecto o pml con id", () => {
    const p = normalizarDatos("prioridad", { titulo: "VOLT", avance: "130", enlace: { tipo: "proyecto", id: "b1" } });
    expect(p).toMatchObject({ titulo: "VOLT", avance: 100, enlace: { tipo: "proyecto", id: "b1" } });
    expect(normalizarDatos("prioridad", { titulo: "x", avance: "", enlace: { tipo: "otro", id: "b1" } })).toMatchObject({ avance: null, enlace: null });
  });

  it("ayuda: estado desconocido (o el viejo «Cerrado») → Abierto; fechas mal escritas → vacías", () => {
    expect(normalizarDatos("ayuda", { solicitud: "Campo", estado: "Listo", fechaCompromiso: "25/11/2026" }))
      .toMatchObject({ estado: "Abierto", fechaCompromiso: "" });
    expect(normalizarDatos("ayuda", { solicitud: "Campo", estado: "Cerrado" }).estado).toBe("Abierto");
    expect(normalizarDatos("ayuda", { solicitud: "Campo", estado: "En curso" }).estado).toBe("En curso");
  });

  it("validarDatos exige el campo principal de cada tipo", () => {
    expect(() => validarDatos("prioridad", { titulo: "  " })).toThrow("reunion-diaria-datos-invalidos");
    expect(() => validarDatos("atasco", {})).toThrow("reunion-diaria-datos-invalidos");
    expect(() => validarDatos("ayuda", { solicitud: "Ayuda" })).not.toThrow();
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
      item("ayuda", { solicitud: "Pruebas LA", proceso: "AH" }, {
        id: "h", creadoAt: new Date(2026, 10, 25, 8).toISOString(), cerradoAt: new Date(2026, 10, 25, 11).toISOString(),
      }),
      item("prioridad", { titulo: "Sigue viva" }, { id: "p" }),
    ]);
    expect(filas.map((f) => f.id)).toEqual(["h", "a"]);
    expect(filas[1]).toMatchObject({
      tipoTxt: "Atasco", texto: "Sin ambiente", contexto: "PM-010 · Luis", agregado: "20/11/2026", completado: "24/11/2026",
      diasEnLista: 3, cerradoPor: "pmo@c807.com",
    });
    expect(filas[0]).toMatchObject({ tipoTxt: "Necesito ayuda", contexto: "AH", agregado: "25/11/2026", completado: "25/11/2026", diasEnLista: 1, cerradoPor: "" });
  });

  it("principalDe: el texto que identifica la fila según su tipo", () => {
    expect(principalDe(item("prioridad", { titulo: "VOLT" }))).toBe("VOLT");
    expect(principalDe(item("atasco", { atasco: "Sin acceso" }))).toBe("Sin acceso");
    expect(principalDe(item("ayuda", { solicitud: "Campo nuevo" }))).toBe("Campo nuevo");
  });
});

describe("indicadores", () => {
  it("NPS con los colores de su tarjeta: ≥50 en meta, 0–49 en riesgo, negativo fuera de meta", () => {
    expect(estadoNps(50)).toBe("en-meta");
    expect(estadoNps(38)).toBe("en-riesgo");
    expect(estadoNps(-5)).toBe("fuera-de-meta");
    expect(estadoNps(null)).toBeNull();
  });

  it("sin datos: las 6 filas existen, sin estado inventado; VPA sin atrasos queda en meta; el Beneficio sin semáforo", () => {
    const filas = indicadoresCriticos(vacio, null);
    expect(filas.map((f) => f.clave)).toEqual(["evm", "calidad", "cumplimiento", "nps", "beneficio", "vpa"]);
    expect(filas.find((f) => f.clave === "evm")).toMatchObject({ actual: "—", estado: null });
    expect(filas.find((f) => f.clave === "beneficio")).toMatchObject({ actual: "—", estado: null, meta: "—" });
    expect(filas.find((f) => f.clave === "vpa")).toMatchObject({ actual: "0", estado: "en-meta", sentido: "↓" });
    expect(indicadoresCriticos(vacio, 108306).find((f) => f.clave === "beneficio")?.actual).toBe("$108,306");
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

  it("sin enlace usa lo manual; con enlace a un PML usa sus datos; enlace a algo que ya no existe → manual y marcado", () => {
    const data = { ...vacio, req: [req({ vem: 0.8, phases: [{ name: "Desarrollo", done: false }] as ReqItem["phases"] })] } as DashboardData;
    const filas = resolverPrioridades([
      item("prioridad", { titulo: "Ticket decimales", owner: "WC", estado: "En curso", avance: 30, detalle: "Ticket 67595" }, { id: "a" }),
      item("prioridad", { titulo: "PML Uno", enlace: { tipo: "pml", id: "R1" }, estado: "ignorado" }, { id: "b" }),
      item("prioridad", { titulo: "Viejo", enlace: { tipo: "proyecto", id: "nope" }, estado: "Manual" }, { id: "c" }),
    ], data);
    expect(filas[0]).toMatchObject({ titulo: "Ticket decimales", estado: "En curso", avance: 30, automatica: false, enlaceRoto: false });
    expect(filas[1]).toMatchObject({ estado: "Off Track", avance: 0, proximoHito: "Desarrollo · 30/11", automatica: true });
    expect(filas[2]).toMatchObject({ estado: "Manual", automatica: false, enlaceRoto: true });
  });
});

describe("atascos y ayuda", () => {
  it("días hábiles desde la fecha «Desde» (0 si es hoy o futura; null sin fecha)", () => {
    expect(diasDesde(d("2026-11-20"), HOY)).toBe(businessDays(d("2026-11-20"), HOY, true));
    expect(diasDesde(HOY, HOY)).toBe(0);
    expect(diasDesde(null, HOY)).toBeNull();
  });

  it("una solicitud con fecha compromiso ya pasada queda marcada como vencida; hoy, futura o sin fecha no", () => {
    const filas = ayudaDelDia([
      item("ayuda", { solicitud: "A", fechaCompromiso: "2026-11-20", estado: "En curso" }, { id: "1" }),
      item("ayuda", { solicitud: "B", fechaCompromiso: "2026-11-25" }, { id: "2" }),
      item("ayuda", { solicitud: "C" }, { id: "3" }),
    ], HOY);
    expect(filas[0]).toMatchObject({ estado: "En curso", fechaCompromiso: "20/11/2026", vencida: true });
    expect(filas[1]).toMatchObject({ estado: "Abierto", vencida: false });
    expect(filas[2]).toMatchObject({ fechaCompromiso: "", vencida: false });
  });
});

describe("logrosRecientes (Cerrado desde el día hábil anterior, al final del informe)", () => {
  const board = { id: "b1", name: "PM-010 | AIR", pm: "Luis Pérez" } as ProjBoard;
  const board2 = { id: "b2", name: "PM-002 | Duca", pm: "Ana Ruiz" } as ProjBoard;
  const sub = (o: Partial<ProjSubitem>) => ({ id: "s", name: "Hito", status: "Done", actualEnd: null, responsible: "", ...o }) as ProjSubitem;
  const it2 = (o: Partial<ProjItem>) => ({
    id: "i", boardId: "b1", boardName: "PM-010 | AIR", name: "Item", status: "Done", endDate: null, subitems: [], resp: "", responsible: "", pm: "", ...o,
  }) as ProjItem;

  it("solo lo cerrado desde el día hábil anterior hasta hoy; con subitems mira los hitos, no el item", () => {
    const proj = [
      it2({ id: "i1", subitems: [sub({ id: "s1", name: "POC", actualEnd: d("2026-11-24") }), sub({ id: "s2", name: "Viejo", actualEnd: d("2026-11-10") })] }),
      it2({ id: "i2", name: "Mesa 2", endDate: HOY }),
      it2({ id: "i3", name: "Abierto", status: "Working on it", endDate: HOY }),
      // el mismo hito repetido bajo otro step (plantilla vieja) no se lista dos veces
      it2({ id: "i4", subitems: [sub({ id: "s3", name: "POC", actualEnd: d("2026-11-24") })] }),
    ];
    expect(logrosRecientes(proj, [board], HOY).map((l) => l.texto)).toEqual(["PM-010: Mesa 2", "PM-010: POC"]);
  });

  it("por proyecto (PM-002 antes que PM-010), con nombre, owner (responsable del hito → del item → PM) y fecha", () => {
    const proj = [
      it2({ id: "i1", resp: "Carlos Gómez", subitems: [sub({ id: "s1", name: "POC", actualEnd: d("2026-11-24"), responsible: "Marta Díaz" })] }),
      it2({ id: "i2", name: "Mesa 2", endDate: HOY, resp: "Carlos Gómez" }),
      it2({ id: "i3", boardId: "b2", boardName: "PM-002 | Duca", name: "Kickoff", endDate: d("2026-11-24") }),
    ];
    expect(logrosRecientes(proj, [board, board2], HOY)).toEqual([
      { id: "i3", proyecto: "PM-002", nombre: "Kickoff", texto: "PM-002: Kickoff", owner: "Ana Ruiz", fecha: "24/11/2026" },
      { id: "i2", proyecto: "PM-010", nombre: "Mesa 2", texto: "PM-010: Mesa 2", owner: "Carlos Gómez", fecha: "25/11/2026" },
      { id: "s1", proyecto: "PM-010", nombre: "POC", texto: "PM-010: POC", owner: "Marta Díaz", fecha: "24/11/2026" },
    ]);
  });

  it("un board sin « | » en el nombre también muestra solo su código", () => {
    const raro = { id: "b3", name: "PM-022 Legacy - Prov 💦", pm: "Ana Ruiz" } as ProjBoard;
    const proj = [it2({ id: "x", boardId: "b3", boardName: raro.name, name: "Kickoff", endDate: HOY })];
    expect(logrosRecientes(proj, [raro], HOY)[0]).toMatchObject({ proyecto: "PM-022", texto: "PM-022: Kickoff" });
  });

  it("un lunes cuenta desde el viernes (con el fin de semana y hoy)", () => {
    const lunes = d("2026-11-23");
    const proj = [19, 20, 22, 23].map((dia) => it2({ id: String(dia), name: `día ${dia}`, endDate: new Date(2026, 10, dia, 12) }));
    expect(logrosRecientes(proj, [board], lunes).map((l) => l.id).sort()).toEqual(["20", "22", "23"]);
  });
});

describe("informe", () => {
  it("armarInforme junta todo y queda válido para guardarse como foto del día", () => {
    const inf = armarInforme({
      data: vacio, confirmacionRoi: null, fecha: "2026-11-25", informa: "JC Rodas", buenasNoticias: "Salió POC",
      buenasNoticiasDa: "", hoy: HOY, ahora: HOY,
      items: [
        item("prioridad", { titulo: "VOLT" }, { id: "p1", orden: 2 }),
        item("prioridad", { titulo: "Duca 2.0" }, { id: "p2", orden: 1 }),
        item("prioridad", { titulo: "Quitada" }, { id: "p3", cerradoAt: HOY.toISOString() }),
        item("atasco", { atasco: "Sin ambiente", desde: "2026-11-20" }, { id: "a1" }),
        item("atasco", { atasco: "Resuelto hoy" }, { id: "a2", cerradoAt: HOY.toISOString() }),
        item("ayuda", { solicitud: "Pruebas LA" }, { id: "h1" }),
        item("ayuda", { solicitud: "Ya atendida" }, { id: "h2", cerradoAt: HOY.toISOString() }),
      ],
    });
    // la última sección cuenta desde el día hábil anterior
    expect(inf.cerradosDesde).toBe("24/11/2026");
    expect(inf.cerradosRecientes).toEqual([]);
    // por orden; lo completado hoy ya no sale en ninguna tabla
    expect(inf.prioridades.map((p) => p.titulo)).toEqual(["Duca 2.0", "VOLT"]);
    expect(inf.atascos).toHaveLength(1);
    expect(inf.ayuda).toHaveLength(1);
    expect(inf.atascos[0]).toMatchObject({ origen: "manual", desde: "20/11/2026" });
    expect(inf.ayuda[0]).toMatchObject({ solicitud: "Pruebas LA", estado: "Abierto" });
    expect(esInformeValido(JSON.parse(JSON.stringify(inf)), "2026-11-25")).toBe(true);
    expect(esInformeValido(inf, "2026-11-24")).toBe(false);
    expect(esInformeValido({ version: 1 }, "2026-11-25")).toBe(false);
  });

  it("iniciales para la columna Owner", () => {
    expect(iniciales("Daniela Alvarez")).toBe("DA");
    expect(iniciales("DA")).toBe("DA");
    expect(iniciales("  ")).toBe("");
  });
});
