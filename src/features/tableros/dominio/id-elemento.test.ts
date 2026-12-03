import { describe, it, expect } from "vitest";
import { planIdsElementos, planIdsVacio, prefijoIdProyecto, ROL_ID_ELEMENTO, type ColumnaParaId, type ElementoParaId } from "./id-elemento";
import { autonumero, siguienteAutonumero } from "./tipos-columna/autonumero";

const col = (o: Partial<ColumnaParaId>): ColumnaParaId => ({ id: "c", nivel: "item", tipo: "texto", rol: null, config: {}, orden: 0, archivada: false, ...o });
const el = (id: string, o: Partial<ElementoParaId> = {}): ElementoParaId => ({ id, grupoId: "g1", parentId: null, orden: 0, valores: {}, archivado: false, ...o });
let n = 0;
const nuevoId = () => `nueva-${++n}`;

describe("prefijo del ID", () => {
  it("el código del proyecto + guion; sin código, el «PM-0xx» del inicio del nombre; sin nada, null", () => {
    expect(prefijoIdProyecto("PM-003", "DUCAfast 2.0 GT")).toBe("PM-003-");
    expect(prefijoIdProyecto(null, "PM-022 Legacy - Prov 💦")).toBe("PM-022-");
    expect(prefijoIdProyecto(null, "Tablero Prueba con Plantilla")).toBeNull();
  });
});

describe("autonumero con dígitos", () => {
  it("rellena con ceros y sigue el mayor número de todas las columnas que se le pasen", () => {
    expect(siguienteAutonumero({ prefijo: "PM-003-", digitos: 3 }, ["PM-003-007", "PM-003-012", null])).toBe("PM-003-013");
    expect(siguienteAutonumero({ prefijo: "IN-" }, ["IN-9"])).toBe("IN-10");
    expect(autonumero.config.validar({ prefijo: "PM-003-", digitos: 3 })).toEqual({ prefijo: "PM-003-", digitos: 3 });
    expect(autonumero.config.validar({ prefijo: "IN-" })).toEqual({ prefijo: "IN-" });
  });
});

describe("planIdsElementos", () => {
  it("la primera vez crea la columna «ID» en items y subelementos (a la izquierda) y numera en el orden del tablero", () => {
    const p = planIdsElementos({
      prefijo: "PM-003-",
      columnas: [col({ id: "status", orden: 2 }), col({ id: "sub-status", nivel: "sub", orden: 1 })],
      grupos: [{ id: "g1", orden: 0 }, { id: "g2", orden: 1 }],
      elementos: [
        el("launch-1", { grupoId: "g2", orden: 0 }),
        el("valuacion-2", { grupoId: "g1", orden: 1 }),
        el("valuacion-1", { grupoId: "g1", orden: 0 }),
        el("hito-b", { grupoId: null, parentId: "launch-1", orden: 1 }),
        el("hito-a", { grupoId: null, parentId: "launch-1", orden: 0 }),
        el("viejo", { grupoId: "g1", orden: 9, archivado: true }),
      ],
      nuevoId,
    });
    expect(p.columnasNuevas.map((c) => [c.nivel, c.titulo, c.rol, c.orden, c.config])).toEqual([
      ["item", "ID", ROL_ID_ELEMENTO, -1, { prefijo: "PM-003-", digitos: 3 }],
      ["sub", "ID", ROL_ID_ELEMENTO, -1, { prefijo: "PM-003-", digitos: 3 }],
    ]);
    const [colItem, colSub] = p.columnasNuevas.map((c) => c.id);
    expect([...p.valores].map(([id, x]) => [id, x.valor, x.columnaId === colSub ? "sub" : x.columnaId === colItem ? "item" : "?"])).toEqual([
      ["valuacion-1", "PM-003-001", "item"],
      ["valuacion-2", "PM-003-002", "item"],
      ["launch-1", "PM-003-003", "item"],
      ["hito-a", "PM-003-004", "sub"],   // los hitos van tras su entregable, en su orden
      ["hito-b", "PM-003-005", "sub"],
    ]);
  });

  it("después solo numera lo que no tiene ID, con UN contador para items y subelementos; no reutiliza números de archivados", () => {
    const columnas = [col({ id: "id-i", tipo: "autonumero", rol: ROL_ID_ELEMENTO }), col({ id: "id-s", nivel: "sub", tipo: "autonumero", rol: ROL_ID_ELEMENTO })];
    const p = planIdsElementos({
      prefijo: "PM-003-", columnas, grupos: [{ id: "g1", orden: 0 }], nuevoId,
      elementos: [
        el("a", { valores: { "id-i": "PM-003-001" } }),
        el("h", { parentId: "a", grupoId: null, valores: { "id-s": "PM-003-007" } }),
        el("borrado", { archivado: true, valores: { "id-i": "PM-003-009" } }),
        el("nuevo", { orden: 5 }),
        el("hito-nuevo", { parentId: "a", grupoId: null, orden: 3 }),
      ],
    });
    expect(p.columnasNuevas).toEqual([]);
    expect([...p.valores].map(([id, x]) => [id, x.columnaId, x.valor])).toEqual([
      ["hito-nuevo", "id-s", "PM-003-010"],
      ["nuevo", "id-i", "PM-003-011"],
    ]);
  });

  it("con todo numerado no hay nada que hacer", () => {
    const columnas = [col({ id: "id-i", tipo: "autonumero", rol: ROL_ID_ELEMENTO }), col({ id: "id-s", nivel: "sub", tipo: "autonumero", rol: ROL_ID_ELEMENTO })];
    const p = planIdsElementos({ prefijo: "PM-001-", columnas, grupos: [], nuevoId, elementos: [el("a", { valores: { "id-i": "PM-001-001" } })] });
    expect(planIdsVacio(p)).toBe(true);
  });
});
