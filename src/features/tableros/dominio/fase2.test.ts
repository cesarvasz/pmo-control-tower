import { describe, expect, it } from "vitest";
import { tableroADefinicion, validarDefinicion } from "./definicion";
import { tableroABoardItems, tableroAProjItems, textoStatusParaMetricas, tituloParaMetricas } from "./metricas";
import type { Columna, Elemento, TableroCompleto } from "./tablero";

const ANA = "11111111-1111-4111-8111-111111111111";

// Un tablero chico, con columnas propias de la app (títulos y etiquetas en español).
const col = (id: string, nivel: "item" | "sub", titulo: string, tipo: string, rol: string | null, config: unknown = {}): Columna =>
  ({ id, nivel, titulo, tipo, rol, config, orden: 0, ancho: null, oculta: false });
const el = (id: string, grupoId: string | null, parentId: string | null, valores: Record<string, unknown>, mondayItemId: string | null = null): Elemento =>
  ({ id, grupoId, parentId, nombre: id, orden: 0, valores, responsables: [], mondayItemId, actualizadoAt: "" });
const estado = { etiquetas: [{ id: "1", texto: "Listo", color: "#00c875", categoria: "hecho" }, { id: "2", texto: "Bloqueado", color: "#e2445c", categoria: "atascado" }] };
const tablero: TableroCompleto = {
  tablero: { id: "t", nombre: "Demo", codigo: "PM-099", categoria: "proyecto", descripcion: null, plantillaId: null, mondayBoardId: null, actualizadoAt: "" },
  grupos: [{ id: "g", titulo: "L | Launch", color: null, orden: 0, fase: "L" }],
  columnas: [
    col("s", "item", "Avance", "status", "status", estado), col("p", "item", "Fechas", "timeline", "plan"),
    col("r", "item", "Dueño", "persona", "responsable"), col("c", "item", "Presupuesto", "numero", "costo"),
    col("x", "item", "Start Date", "fecha", null), col("ss", "sub", "Avance", "status", "status", estado), col("rs", "sub", "Dueño", "persona", "responsable"),
    // El TLD es un Espejo del directorio sobre el Responsable (como el lookup de Monday).
    col("tld", "sub", "TLD", "espejo", null, { columna: "rs", campo: "tld" }),
  ],
  elementos: [
    el("i1", "g", null, { s: "1", p: { desde: "2026-01-01", hasta: "2026-01-31" }, r: [ANA], c: 100, x: "2026-01-02" }, "900"),
    el("s1", null, "i1", { ss: "2", rs: [ANA] }),
  ],
};
const personas = new Map([[ANA, { nombre: "Ana López", tld: "JA" }]]);

describe("adaptador de métricas", () => {
  it("emite cada rol con el título que espera projProcess y traduce etiquetas propias", () => {
    expect(tituloParaMetricas({ rol: "plan", nivel: "sub", titulo: "x" })).toBe("Timeline");
    expect(textoStatusParaMetricas("Listo", "hecho")).toBe("Done");
    expect(textoStatusParaMetricas("Stuck Interno", "atascado")).toBe("Stuck Interno");
    // Las plantillas de la app dicen «Working On It»: sale con la mayúscula que esperan las métricas y el CPM (2026-12-30).
    expect(textoStatusParaMetricas("Working On It", "en_curso")).toBe("Working on it");
    expect(textoStatusParaMetricas("future steps", "sin_iniciar")).toBe("Future Steps");
    const [item] = tableroABoardItems(tablero, personas);
    const por = (t: string) => item.column_values.find((c) => c.column?.title === t);
    expect(item.id).toBe("900"); // conserva el id de Monday
    expect(por("Status")?.text).toBe("Done");
    expect(por("CPM")?.text).toBe("2026-01-01 - 2026-01-31");
    expect(por("Responsible")?.display_value).toBe("Ana López");
    expect(por("Cost $")?.text).toBe("100");
    expect(por("Start Date")?.text).toBe("2026-01-02");
    expect(item.subitems?.[0].column_values.find((c) => c.column?.title === "TLD")?.display_value).toBe("JA");
  });

  it("projProcess lo mide: fecha límite del fin del plan, costo, status", () => {
    const [p] = tableroAProjItems(tablero, personas);
    expect(p.boardName).toBe("PM-099 | Demo");
    expect(p.status).toBe("Done");
    expect(p.deadline?.getDate()).toBe(31);
    expect(p.cost).toBe(100);
    expect(p.responsible).toBe("Ana López");
    expect(p.subitems[0].status).toBe("Stuck");
    expect(p.subitems[0].tld).toBe("JA");
  });
});

describe("plantillas", () => {
  it("tablero → plantilla: estructura y, si se pide, nombres, Responsable y valores de estructura; sin fechas ni avances", () => {
    const sin = tableroADefinicion(tablero, false);
    expect(sin.elementos).toEqual([]);
    expect(sin.columnas).toHaveLength(8);
    const con = tableroADefinicion(tablero, true);
    expect(con.elementos.map((e) => [e.nombre, e.valores])).toEqual([["i1", { c: 100, r: [ANA] }], ["s1", { rs: [ANA] }]]);
  });

  it("el «ID» del proyecto (PM-099-001) no pasa a la plantilla: cada tablero nuevo recibe el suyo", () => {
    const conId: TableroCompleto = {
      ...tablero,
      columnas: [...tablero.columnas, col("id", "item", "ID", "autonumero", "id_elemento", { prefijo: "PM-099-", digitos: 3 }), col("ids", "sub", "ID", "autonumero", "id_elemento", { prefijo: "PM-099-", digitos: 3 })],
      elementos: [el("i1", "g", null, { ...tablero.elementos[0].valores, id: "PM-099-001" }), el("s1", null, "i1", { ids: "PM-099-002" })],
    };
    const d = tableroADefinicion(conId, true);
    expect(d.columnas).toHaveLength(8);
    expect(d.columnas.some((c) => c.rol === "id_elemento")).toBe(false);
    expect(d.elementos.map((e) => e.valores)).toEqual([{ c: 100, r: [ANA] }, {}]);
  });

  it("validarDefinicion descarta lo inválido en vez de fallar", () => {
    const d = validarDefinicion({
      grupos: [{ clave: "a", titulo: "A", fase: "Z" }],
      columnas: [{ clave: "c1", tipo: "nada" }, { clave: "c2", tipo: "fecha", rol: "fin_real" }, { clave: "c3", tipo: "fecha", rol: "fin_real" }],
      elementos: [{ clave: "e2", padre: "e1", nombre: "huérfano" }, { clave: "e1", grupo: "a", nombre: "uno" }, { clave: "e3", grupo: "zz" }],
    });
    expect(d.grupos).toEqual([{ clave: "a", titulo: "A", color: null, fase: null }]);
    expect(d.columnas.map((c) => [c.clave, c.rol])).toEqual([["c2", "fin_real"], ["c3", null]]);
    expect(d.elementos.map((e) => e.clave)).toEqual(["e1"]);
    expect(validarDefinicion(null).grupos).toHaveLength(1);
  });
});

describe("plantillas: el Status de arranque sí viaja", () => {
  it("un Status «sin iniciar» se guarda en la plantilla; En curso o Hecho (avances) no", () => {
    const etapas = { etiquetas: [{ id: "3", texto: "Done", color: "#00c875", categoria: "hecho" }, { id: "5", texto: "Future Steps", color: "#2149e8", categoria: "sin_iniciar" }] };
    const t: TableroCompleto = {
      ...tablero,
      columnas: [col("s", "item", "Status", "status", "status", etapas), col("n", "item", "Notas", "texto", null)],
      elementos: [el("a", "g", null, { s: "5", n: "x" }), el("b", "g", null, { s: "3", n: "y" }), el("c", "g", null, { s: "9" })],
    };
    expect(tableroADefinicion(t, true).elementos.map((e) => e.valores)).toEqual([{ s: "5", n: "x" }, { n: "y" }, {}]);
  });
});

describe("plantillas: el Responsable y el ID oculto", () => {
  const PERSONA = "11111111-1111-4111-8111-111111111111";
  const base = (): TableroCompleto => ({
    ...tablero,
    columnas: [col("r", "item", "Responsible", "persona", "responsable"), col("id", "item", "ID", "autonumero", "id_elemento", {}), col("ids", "sub", "ID", "autonumero", "id_elemento", {})],
    elementos: [
      el("a", "g", null, { r: [PERSONA], id: "PM-1-001" }),
      { ...el("b", "g", null, { r: [PERSONA] }), responsableRol: "pm" },
    ],
  });
  it("el Responsable viaja con su persona, salvo en los elementos marcados con un rol (PM/CKU)", () => {
    expect(tableroADefinicion(base(), true).elementos.map((e) => e.valores)).toEqual([{ r: [PERSONA] }, {}]);
  });
  it("guarda qué columnas ID estaban ocultas y validarDefinicion las conserva", () => {
    const t = base();
    expect(tableroADefinicion(t, false).idsOcultos).toBeUndefined();
    const oculto: TableroCompleto = { ...t, columnas: t.columnas.map((c) => (c.id === "id" ? { ...c, oculta: true } : c)) };
    const d = tableroADefinicion(oculto, false);
    expect(d.idsOcultos).toEqual(["item"]);
    expect(validarDefinicion(JSON.parse(JSON.stringify(d))).idsOcultos).toEqual(["item"]);
    expect(validarDefinicion({ grupos: [], columnas: [], elementos: [], idsOcultos: ["x"] }).idsOcultos).toBeUndefined();
  });
});
