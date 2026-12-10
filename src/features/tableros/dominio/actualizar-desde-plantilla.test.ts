import { describe, expect, it } from "vitest";
import type { ColumnaDef, DefinicionTablero, ElementoDef, GrupoDef } from "./definicion";
import { planActualizacion, resumenPlan, type EstadoTablero } from "./actualizar-desde-plantilla";

const g = (clave: string, titulo: string): GrupoDef => ({ clave, titulo, color: null, fase: null });
const c = (clave: string, titulo: string, tipo = "texto", rol: string | null = null, nivel: "item" | "sub" = "item"): ColumnaDef =>
  ({ clave, nivel, titulo, tipo, rol, config: {}, oculta: false, ancho: null });
const e = (clave: string, nombre: string, grupo: string | null, padre: string | null = null): ElementoDef => ({ clave, grupo, padre, nombre, valores: {} });
const def = (p: Partial<DefinicionTablero>): DefinicionTablero => ({ version: 1, grupos: [], columnas: [], elementos: [], ...p });
const estado = (p: Partial<EstadoTablero>): EstadoTablero => ({ grupos: [], columnas: [], elementos: [], ...p });

describe("planActualizacion", () => {
  it("un tablero igual a la plantilla no tiene nada que actualizar (aunque cambien mayúsculas y tildes)", () => {
    const p = planActualizacion(
      def({ grupos: [g("a", "L | Launch")], columnas: [c("x", "Fecha límite")], elementos: [e("e1", "Entregable 1", "a"), e("s1", "Actividad", null, "e1")] }),
      estado({
        grupos: [{ id: "G1", titulo: "l | launch", archivado: false }],
        columnas: [{ id: "C1", nivel: "item", titulo: "FECHA LIMITE", tipo: "texto", rol: null, archivada: false }],
        elementos: [
          { id: "E1", grupoId: "G1", parentId: null, nombre: "entregable 1", archivado: false },
          { id: "S1", grupoId: null, parentId: "E1", nombre: "Actividad", archivado: false },
        ],
      }),
    );
    expect(p.vacio).toBe(true);
    expect(resumenPlan(p).vacio).toBe(true);
  });

  it("agrega el grupo, la columna y los elementos que le faltan", () => {
    const p = planActualizacion(
      def({
        grupos: [g("a", "Launch"), g("b", "Operación")],
        columnas: [c("x", "Fecha"), c("y", "Costo", "numero")],
        elementos: [e("e1", "Nuevo entregable", "a"), e("s1", "Su actividad", null, "e1"), e("e2", "Hito de operación", "b")],
      }),
      estado({
        grupos: [{ id: "G1", titulo: "Launch", archivado: false }],
        columnas: [{ id: "C1", nivel: "item", titulo: "Fecha", tipo: "texto", rol: null, archivada: false }],
      }),
    );
    expect(p.grupos.map((x) => x.titulo)).toEqual(["Operación"]);
    expect(p.columnas.map((x) => x.titulo)).toEqual(["Costo"]);
    expect(p.elementos.map((x) => x.def.clave)).toEqual(["e1", "e2", "s1"]);
    const e1 = p.elementos.find((x) => x.def.clave === "e1")!;
    expect(e1.grupo).toEqual({ id: "G1" });
    expect(p.elementos.find((x) => x.def.clave === "e2")!.grupo).toEqual({ clave: "b" });
    expect(p.elementos.find((x) => x.def.clave === "s1")!.padre).toEqual({ clave: "e1" });
    const r = resumenPlan(p);
    expect(r.items).toBe(2);
    expect(r.subelementos).toBe(1);
  });

  it("a un item que ya existe solo le agrega los subelementos que faltan", () => {
    const p = planActualizacion(
      def({ grupos: [g("a", "Launch")], elementos: [e("e1", "Entregable", "a"), e("s1", "Ya está", null, "e1"), e("s2", "Falta", null, "e1")] }),
      estado({
        grupos: [{ id: "G1", titulo: "Launch", archivado: false }],
        elementos: [
          { id: "E1", grupoId: "G1", parentId: null, nombre: "Entregable", archivado: false },
          { id: "S1", grupoId: null, parentId: "E1", nombre: "Ya está", archivado: false },
        ],
      }),
    );
    expect(p.elementos).toHaveLength(1);
    expect(p.elementos[0].def.nombre).toBe("Falta");
    expect(p.elementos[0].padre).toEqual({ id: "E1" });
  });

  it("no resucita lo que el equipo archivó: grupo, columna, elemento", () => {
    const p = planActualizacion(
      def({ grupos: [g("a", "Launch"), g("b", "Viejo")], columnas: [c("x", "Fecha"), c("y", "Quitada")], elementos: [e("e1", "Entregable", "a"), e("e2", "Algo", "b")] }),
      estado({
        grupos: [{ id: "G1", titulo: "Launch", archivado: false }, { id: "G2", titulo: "Viejo", archivado: true }],
        columnas: [
          { id: "C1", nivel: "item", titulo: "Fecha", tipo: "texto", rol: null, archivada: false },
          { id: "C2", nivel: "item", titulo: "Quitada", tipo: "texto", rol: null, archivada: true },
        ],
        elementos: [{ id: "E1", grupoId: "G1", parentId: null, nombre: "Entregable", archivado: true }],
      }),
    );
    expect(p.vacio).toBe(true);
  });

  it("asigna el rol a una columna existente que no lo tenía, si ese rol está libre", () => {
    const p = planActualizacion(
      def({ columnas: [c("x", "Responsable", "persona", "responsable"), c("y", "Fecha", "fecha", "fecha_limite")] }),
      estado({
        columnas: [
          { id: "C1", nivel: "item", titulo: "Responsable", tipo: "persona", rol: null, archivada: false },
          { id: "C2", nivel: "item", titulo: "Fecha", tipo: "fecha", rol: null, archivada: false },
          { id: "C3", nivel: "item", titulo: "Otra fecha", tipo: "fecha", rol: "fecha_limite", archivada: false },
        ],
      }),
    );
    expect(p.roles).toEqual([{ columnaId: "C1", titulo: "Responsable", rol: "responsable" }]);
    expect(p.avisos.some((a) => a.includes("Fecha") && a.includes("fecha_limite"))).toBe(true);
  });

  it("una columna nueva cuyo rol ya usa otra entra sin rol; si el tipo difiere, solo avisa", () => {
    const p = planActualizacion(
      def({ columnas: [c("x", "Costo plan", "numero", "costo"), c("y", "Estado", "status")] }),
      estado({
        columnas: [
          { id: "C1", nivel: "item", titulo: "Costo", tipo: "formula", rol: "costo", archivada: false },
          { id: "C2", nivel: "item", titulo: "Estado", tipo: "texto", rol: null, archivada: false },
        ],
      }),
    );
    expect(p.columnas).toHaveLength(1);
    expect(p.columnas[0].rol).toBeNull();
    expect(p.avisos).toHaveLength(2);
  });

  it("las columnas se emparejan por nivel: una de item no cuenta como una de subelemento", () => {
    const p = planActualizacion(
      def({ columnas: [c("x", "Fecha", "fecha", null, "sub")] }),
      estado({ columnas: [{ id: "C1", nivel: "item", titulo: "Fecha", tipo: "fecha", rol: null, archivada: false }] }),
    );
    expect(p.columnas).toHaveLength(1);
  });
});

describe("planActualizacion · etiquetas y orden de las columnas que ya existen", () => {
  const et = (id: string, texto: string) => ({ id, texto, color: "#00c875", categoria: "hecho" });
  const status = (clave: string, etiquetas: unknown[]): ColumnaDef => ({ ...c(clave, "Status", "status"), config: { etiquetas } });
  const tabla = (id: string, titulo: string, orden: number, extra: Partial<EstadoTablero["columnas"][number]> = {}) =>
    ({ id, nivel: "item" as const, titulo, tipo: "texto", rol: null, archivada: false, orden, ...extra });

  type Et = { id: string; texto: string; color: string; categoria: string };
  const textos = (cfg: unknown) => (cfg as { etiquetas: Et[] }).etiquetas.map((x) => `${x.id}:${x.texto}`);
  const columnaStatus = (etiquetas: Et[], id = "C1") => ({ id, nivel: "item" as const, titulo: "Status", tipo: "status", rol: null, archivada: false, config: { etiquetas } });

  it("el caso real: la plantilla renombró «En curso» a «Working On It» y el tablero ya tenía las repetidas: queda como la plantilla", () => {
    const p = planActualizacion(
      def({ columnas: [status("s", [et("1", "Working On It"), et("2", "Stuck"), et("3", "Done"), et("4", "On Hold"), et("5", "Future Steps")])] }),
      estado({
        uso: { C1: { "5": 2, "6": 1 } },
        columnas: [columnaStatus([
          et("1", "En curso"), et("2", "Atascado"), et("3", "Listo"), et("4", "On Hold"), et("5", "Future Steps"),
          et("6", "Working On It"), et("7", "Stuck"), et("8", "Done"),
        ])],
      }),
    );
    expect(p.etiquetas).toHaveLength(1);
    const x = p.etiquetas[0];
    expect(textos(x.config)).toEqual(["1:Working On It", "2:Stuck", "3:Done", "4:On Hold", "5:Future Steps"]);
    expect(x.renombradas).toEqual([{ de: "En curso", a: "Working On It" }, { de: "Atascado", a: "Stuck" }, { de: "Listo", a: "Done" }]);
    expect(x.fusionadas.map((y) => y.de)).toEqual(["Working On It", "Stuck", "Done"]); // las repetidas
    expect(x.remapa).toEqual({ "6": "1", "7": "2", "8": "3" }); // los elementos que usaban «6» pasan a «1»
    expect(x.agregadas).toEqual([]);
    expect(x.quitadas).toEqual([]);
    expect(p.avisos).toEqual([]);
    expect(resumenPlan(p).etiquetas[0].renombradas).toHaveLength(3);
  });

  it("agrega las nuevas (con un id libre) y quita las que ya no están solo si ningún elemento las usa", () => {
    const p = planActualizacion(
      def({ columnas: [status("s", [et("1", "En curso"), et("2", "Listo"), et("9", "On Hold")])] }),
      estado({
        uso: { C1: { "3": 2 } },
        columnas: [columnaStatus([et("1", "En curso"), et("2", "Listo"), et("3", "Mía usada"), et("4", "Mía sin uso")])],
      }),
    );
    const x = p.etiquetas[0];
    expect(textos(x.config)).toEqual(["1:En curso", "2:Listo", "9:On Hold", "3:Mía usada"]);
    expect(x.agregadas).toEqual(["On Hold"]);
    expect(x.quitadas).toEqual(["Mía sin uso"]);
    expect(p.avisos.join()).toMatch(/«Mía usada».*2 elementos: se conserva/);
  });

  it("una etiqueta repetida o con otro color se iguala a la plantilla por su texto o su id; sin diferencias no hay nada que hacer", () => {
    const igual = planActualizacion(def({ columnas: [status("s", [et("1", "En curso")])] }), estado({ columnas: [columnaStatus([et("9", "En curso")])] }));
    expect(igual.vacio).toBe(true); // mismo texto, color y categoría (aunque con otro id): nada cambia
    const otroColor = planActualizacion(
      def({ columnas: [status("s", [{ ...et("1", "Listo"), color: "#111111" }])] }),
      estado({ columnas: [columnaStatus([et("1", "Listo")])] }),
    );
    expect(otroColor.etiquetas[0].ajustadas).toEqual(["Listo"]);
  });

  it("la lista de opciones de una Lista también se iguala, y el resto de su config no cambia", () => {
    const lista = planActualizacion(
      def({ columnas: [{ ...c("l", "Tipo", "dropdown"), config: { opciones: [{ id: "a", texto: "Hito" }, { id: "b", texto: "Entregable" }], multiple: true } }] }),
      estado({ columnas: [{ id: "C1", nivel: "item", titulo: "Tipo", tipo: "dropdown", rol: null, archivada: false, config: { opciones: [{ id: "a", texto: "Hito" }], multiple: false } }] }),
    );
    expect(lista.etiquetas[0].agregadas).toEqual(["Entregable"]);
    expect(lista.etiquetas[0].config).toMatchObject({ multiple: false });
  });

  it("acomoda las columnas como en la plantilla; las que no son de la plantilla conservan su lugar", () => {
    const p = planActualizacion(
      def({ columnas: [c("a", "Status"), c("b", "Responsable"), c("d", "Fecha")] }),
      estado({ columnas: [tabla("R", "Responsable", 0), tabla("S", "Status", 1), tabla("X", "Mía del equipo", 2), tabla("F", "Fecha", 3)] }),
    );
    // Los lugares de las tres de la plantilla (0, 1, 3) se llenan en su orden: Status 0, Responsable 1, Fecha 3. «Mía del equipo» sigue en el 2.
    expect(p.orden.map((o) => [o.titulo, o.orden]).sort()).toEqual([["Responsable", 1], ["Status", 0]]);
    expect(resumenPlan(p).reordenadas).toEqual({ item: 2, sub: 0 });
  });

  it("si ya están en el orden de la plantilla, o no se sabe su lugar actual, no reordena", () => {
    const igual = planActualizacion(def({ columnas: [c("a", "Status"), c("b", "Responsable")] }), estado({ columnas: [tabla("S", "Status", 0), tabla("R", "Responsable", 1)] }));
    expect(igual.orden).toEqual([]);
    const sinLugar = planActualizacion(def({ columnas: [c("a", "Status"), c("b", "Responsable")] }),
      estado({ columnas: [{ id: "R", nivel: "item", titulo: "Responsable", tipo: "texto", rol: null, archivada: false }, { id: "S", nivel: "item", titulo: "Status", tipo: "texto", rol: null, archivada: false }] }));
    expect(sinLugar.orden).toEqual([]);
  });
});

describe("planActualizacion · columnas que la plantilla renombró", () => {
  const col = (id: string, titulo: string, tipo: string, rol: string | null, nivel: "item" | "sub" = "item") =>
    ({ id, nivel, titulo, tipo, rol, archivada: false });

  it("empareja por rol (y tipo) la columna renombrada: se renombra en vez de agregar una repetida", () => {
    const p = planActualizacion(
      def({ columnas: [c("x", "Done Date", "fecha", "fin_real"), c("y", "Hrs. Day", "numero", "horas_dia")] }),
      estado({ columnas: [col("C1", "Fecha Done", "fecha", "fin_real"), col("C2", "Horas por día", "numero", "horas_dia")] }),
    );
    expect(p.columnas).toEqual([]);
    expect(p.renombradas).toEqual([
      { columnaId: "C1", nivel: "item", de: "Fecha Done", a: "Done Date" },
      { columnaId: "C2", nivel: "item", de: "Horas por día", a: "Hrs. Day" },
    ]);
    expect(p.columnaExistente.get("x")).toBe("C1");
    expect(p.vacio).toBe(false);
    expect(resumenPlan(p).renombradas).toHaveLength(2);
  });

  it("no empareja por rol si el tipo es distinto, ni columnas de otro nivel, ni una que ya se emparejó por título", () => {
    const p = planActualizacion(
      def({ columnas: [c("x", "Done Date", "texto", "fin_real"), c("y", "Done Date", "fecha", "fin_real", "sub"), c("z", "Inicio", "fecha", "inicio_real")] }),
      estado({ columnas: [col("C1", "Fecha Done", "fecha", "fin_real"), col("C3", "Inicio", "fecha", "inicio_real")] }),
    );
    expect(p.renombradas).toEqual([]);
    expect(p.columnas.map((x) => x.clave)).toEqual(["x", "y"]); // las dos son nuevas
  });

  it("una columna sin rol que la plantilla renombró no se adivina: entra como nueva", () => {
    const p = planActualizacion(def({ columnas: [c("x", "Notes", "texto")] }), estado({ columnas: [col("C1", "Notas", "texto", null)] }));
    expect(p.renombradas).toEqual([]);
    expect(p.columnas).toHaveLength(1);
  });

  it("una columna archivada con el mismo título no tapa a la activa renombrada", () => {
    const p = planActualizacion(
      def({ columnas: [c("x", "Done Date", "fecha", "fin_real")] }),
      estado({ columnas: [col("C1", "Fecha Done", "fecha", "fin_real"), { ...col("C2", "Done Date", "fecha", null), archivada: true }] }),
    );
    expect(p.renombradas).toEqual([{ columnaId: "C1", nivel: "item", de: "Fecha Done", a: "Done Date" }]);
    expect(p.columnas).toEqual([]);
  });

  it("cambiar solo mayúsculas o tildes no cuenta como renombrar", () => {
    const p = planActualizacion(def({ columnas: [c("x", "Fecha límite", "texto")] }), estado({ columnas: [col("C1", "FECHA LIMITE", "texto", null)] }));
    expect(p.renombradas).toEqual([]);
    expect(p.vacio).toBe(true);
  });
});

describe("planActualizacion · grupos que la plantilla renombró", () => {
  const gf = (clave: string, titulo: string, fase: GrupoDef["fase"]): GrupoDef => ({ clave, titulo, color: null, fase });
  const grupoT = (id: string, titulo: string, fase: string | null, archivado = false) => ({ id, titulo, fase, archivado });
  const items = (grupoId: string, ...nombres: string[]) => nombres.map((n, i) => ({ id: `${grupoId}-${i}`, grupoId, parentId: null, nombre: n, archivado: false }));

  it("el caso real: «R | … (Clase C)» pasa a «(Clase A)»: se renombra por su fase y no se repiten sus elementos", () => {
    const p = planActualizacion(
      def({
        grupos: [gf("v", "V | Valuación", "V"), gf("r", "R | Resultado | Beneficio (Clase A)", "R")],
        elementos: [e("e1", "Beneficio confirmado mes 1", "r"), e("e2", "HITO: Cierre OP del proyecto", "r")],
      }),
      estado({
        grupos: [grupoT("GV", "V | Valuación", "V"), grupoT("GR", "R | Resultado | Beneficio (Clase C)", "R")],
        elementos: items("GR", "Beneficio confirmado mes 1", "HITO: Cierre OP del proyecto"),
      }),
    );
    expect(p.grupos).toEqual([]);
    expect(p.gruposRenombrados).toEqual([{ grupoId: "GR", de: "R | Resultado | Beneficio (Clase C)", a: "R | Resultado | Beneficio (Clase A)" }]);
    expect(p.elementos).toEqual([]);
    expect(p.vacio).toBe(false);
    expect(resumenPlan(p).gruposRenombrados).toEqual([{ de: "R | Resultado | Beneficio (Clase C)", a: "R | Resultado | Beneficio (Clase A)" }]);
  });

  it("la repetida que dejó una actualización anterior, ya archivada, no tapa al grupo activo renombrado", () => {
    const p = planActualizacion(
      def({ grupos: [gf("r", "R | Beneficio (Clase A)", "R")], elementos: [e("e1", "Reporte", "r")] }),
      estado({
        grupos: [grupoT("GR", "R | Beneficio (Clase C)", "R"), grupoT("GX", "R | Beneficio (Clase A)", "R", true)],
        elementos: [...items("GR", "Reporte"), { ...items("GX", "Reporte")[0], archivado: true }],
      }),
    );
    expect(p.gruposRenombrados).toEqual([{ grupoId: "GR", de: "R | Beneficio (Clase C)", a: "R | Beneficio (Clase A)" }]);
    expect(p.grupos).toEqual([]);
    expect(p.elementos).toEqual([]);
  });

  it("sin fase, con varios grupos de esa fase, o con un grupo ya emparejado por título: no se adivina (entra como nuevo)", () => {
    // Sin fase.
    expect(planActualizacion(def({ grupos: [gf("a", "Lanzamiento", null)] }), estado({ grupos: [grupoT("G1", "Launch", null)] })).grupos).toHaveLength(1);
    // Dos grupos del tablero con esa fase: ambiguo, se avisa.
    const ambiguo = planActualizacion(def({ grupos: [gf("a", "L | Lanzamiento", "L")] }), estado({ grupos: [grupoT("G1", "L | Launch", "L"), grupoT("G2", "L | Launch 2", "L")] }));
    expect(ambiguo.grupos).toHaveLength(1);
    expect(ambiguo.gruposRenombrados).toEqual([]);
    expect(ambiguo.avisos.join(" ")).toContain("varios grupos de la fase L");
    // El único grupo de esa fase ya es pareja (por título) de otro grupo de la plantilla.
    const tomado = planActualizacion(def({ grupos: [gf("a", "L | Launch", "L"), gf("b", "L | Extra", "L")] }), estado({ grupos: [grupoT("G1", "L | Launch", "L")] }));
    expect(tomado.gruposRenombrados).toEqual([]);
    expect(tomado.grupos.map((x) => x.titulo)).toEqual(["L | Extra"]);
  });

  it("un grupo que el equipo archivó (con el nombre de la plantilla) y sin otro activo de su fase no se vuelve a traer", () => {
    const p = planActualizacion(def({ grupos: [gf("r", "R | Beneficio", "R")] }), estado({ grupos: [grupoT("GR", "R | Beneficio", "R", true)] }));
    expect(p.vacio).toBe(true);
  });
});
