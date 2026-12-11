import { describe, expect, it } from "vitest";
import { cumplimientoMedido, notasCalidadMedidas, sinMedicionPorItem, unidadesMedidas } from "@/lib/medicionItem";
import { tableroAProjItems } from "./metricas";
import { seMidePorItem, type Columna, type Elemento, type TableroCompleto } from "./tablero";

// El adaptador marca los proyectos de la app con la columna «Medición» (dueño, rol del atraso y CKUs) y projProcess la lee: de ahí salen
// las unidades medidas por item. Los proyectos de Monday y los demás tableros no la llevan.

const ANA = "11111111-1111-4111-8111-111111111111"; // CKU del proyecto
const LUIS = "22222222-2222-4222-8222-222222222222"; // PM
const personas = new Map([[ANA, { nombre: "Ana López", tld: "AL" }], [LUIS, { nombre: "Luis Pérez", tld: "LP" }]]);

const col = (id: string, nivel: "item" | "sub", titulo: string, tipo: string, rol: string | null, config: unknown = {}): Columna =>
  ({ id, nivel, titulo, tipo, rol, config, orden: 0, ancho: null, oculta: false });
const estado = { etiquetas: [{ id: "1", texto: "Listo", color: "#00c875", categoria: "hecho" }, { id: "2", texto: "En curso", color: "#fdab3d", categoria: "en_curso" }] };
const el = (id: string, parentId: string | null, valores: Record<string, unknown>, o: Partial<Elemento> = {}): Elemento =>
  ({ id, grupoId: parentId ? null : "g", parentId, nombre: id, orden: 0, valores, responsables: [], mondayItemId: null, actualizadoAt: "", ...o });

function tablero(elementos: Elemento[], t: Partial<TableroCompleto["tablero"]> = {}): TableroCompleto {
  const cols = (nivel: "item" | "sub") => [
    col(`${nivel}s`, nivel, "Estado", "status", "status", estado), col(`${nivel}r`, nivel, "Responsable", "persona", "responsable"),
    col(`${nivel}l`, nivel, "Limit Date", "fecha", "fecha_limite"), col(`${nivel}n`, nivel, "New Limit Date", "fecha", "nueva_fecha_limite"),
    col(`${nivel}f`, nivel, "Fecha Done", "fecha", "fin_real"),
  ];
  return {
    tablero: { id: "t", nombre: "Demo", codigo: "PM-099", categoria: "proyecto", descripcion: null, plantillaId: null, mondayBoardId: null, desdeIniciativa: "IN-1", actualizadoAt: "", ...t },
    grupos: [{ id: "g", titulo: "L | Launch", color: null, orden: 0, fase: "L" }],
    columnas: [...cols("item"), ...cols("sub")],
    elementos,
  };
}

describe("medición por item en el adaptador", () => {
  it("se miden por item los proyectos de la app creados desde una iniciativa, y solo ellos", () => {
    const base = tablero([]).tablero;
    expect(seMidePorItem(base)).toBe(true);
    expect(seMidePorItem({ ...base, mondayBoardId: "123" })).toBe(false); // viene de Monday
    expect(seMidePorItem({ ...base, desdeIniciativa: null })).toBe(false); // no nació de una iniciativa
    expect(seMidePorItem({ ...base, categoria: "iniciativas" })).toBe(false);
  });

  it("sin la opción, el tablero sale como siempre (sin marca de medición)", () => {
    const t = tablero([el("i1", null, { items: "1", itemr: [LUIS], iteml: "2026-12-10", itemf: "2026-12-10" })]);
    expect(tableroAProjItems(t, personas)[0].medicion).toBeUndefined();
  });

  it("marca cada item y subitem con su dueño, el rol del atraso y los CKU", () => {
    const t = tablero([
      el("i1", null, { items: "1", itemr: [ANA], iteml: "2026-12-10", itemf: "2026-12-12" }, { responsableRol: "cku", atrasoRol: "cku", responsables: [ANA] }),
      el("s1", "i1", { subs: "1", subr: [LUIS], subl: "2026-12-10", subf: "2026-12-10" }, { responsables: [LUIS] }),
    ]);
    const [p] = tableroAProjItems(t, personas, {}, { ckus: ["Ana López"] });
    expect(p.medicion).toEqual({ dueno: "cku", atraso: "cku", ckus: ["Ana López"] });
    expect(p.subitems[0].medicion).toEqual({ dueno: null, atraso: null, ckus: ["Ana López"] });
  });

  it("de punta a punta: el item tarde cargado al CKU le cuenta al CKU y no al PM; el subitem a tiempo les suma", () => {
    const t = tablero([
      el("i1", null, { items: "1", itemr: [ANA], iteml: "2026-12-10", itemf: "2026-12-12" }, { responsableRol: "cku", atrasoRol: "cku", responsables: [ANA] }),
      el("s1", "i1", { subs: "1", subl: "2026-12-10", subf: "2026-12-10" }, { responsables: [ANA] }), // sin rol, pero su persona es la CKU → dueño CKU
      el("s2", "i1", { subs: "2", subl: "2026-12-10" }), // en curso: sin veredicto
    ]);
    const projs = tableroAProjItems(t, personas, {}, { ckus: ["Ana López"] });
    expect(unidadesMedidas(projs).map((u) => [u.id, u.cumplimiento, u.calidad])).toEqual([["i1", "tarde", 0], ["s1", "a-tiempo", 100], ["s2", null, null]]);
    expect(cumplimientoMedido(projs, { rol: "pm" })).toEqual({ total: 1, onTime: 1 });
    expect(cumplimientoMedido(projs, { rol: "cku", nombre: "Ana López" })).toEqual({ total: 2, onTime: 1 });
    expect(notasCalidadMedidas(projs, { rol: "cku", nombre: "Ana López" })).toEqual([0, 100]);
    expect(sinMedicionPorItem(projs)).toEqual([]);
  });

  it("una New Limit Date aprobada cuenta para Cumplimiento (no es tarde) pero no para Calidad (0)", () => {
    const t = tablero([el("i1", null, { items: "1", itemr: [LUIS], iteml: "2026-12-10", itemn: "2026-12-20", itemf: "2026-12-15" }, { atrasoRol: "pm" })]);
    const projs = tableroAProjItems(t, personas, {}, { ckus: [] });
    expect(cumplimientoMedido(projs, { rol: "pm" })).toEqual({ total: 1, onTime: 1 });
    expect(notasCalidadMedidas(projs, { rol: "pm" })).toEqual([0]);
  });
});
