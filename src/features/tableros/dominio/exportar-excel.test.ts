import { describe, expect, it } from "vitest";
import type { Columna, Elemento, Grupo } from "./tablero";
import { celdasDe, columnasExportables, encabezadosDe, entregablesDe, hojasExportacion, nombreArchivoExportacion, type DatosExportacion } from "./exportar-excel";

let n = 0;
const P1 = "11111111-1111-4111-8111-111111111111", P2 = "22222222-2222-4222-8222-222222222222";
const col = (p: Partial<Columna> & Pick<Columna, "titulo" | "tipo">): Columna => ({
  id: `c${++n}`, nivel: "item", rol: null, config: {}, orden: n, ancho: null, oculta: false, ...p,
});
const el = (p: Partial<Elemento> & Pick<Elemento, "id" | "nombre">): Elemento => ({
  grupoId: "g1", parentId: null, orden: 0, valores: {}, responsables: [], mondayItemId: null, actualizadoAt: "2026-12-28T00:00:00Z", ...p,
});

const tipo = col({ titulo: "Type", tipo: "dropdown", rol: "tipo_elemento", config: { multiple: false, opciones: [{ id: "1", texto: "Hito" }, { id: "2", texto: "Entregable" }, { id: "3", texto: "Actividad" }] } });
const status = col({ titulo: "Status", tipo: "status", rol: "status", config: { etiquetas: [{ id: "3", texto: "Done", color: "#00c875", categoria: "hecho" }] } });
const resp = col({ titulo: "Responsible", tipo: "persona", rol: "responsable" });
const cpm = col({ titulo: "CPM", tipo: "timeline", rol: "plan" });
const limite = col({ titulo: "Limit Date", tipo: "formula", rol: "fecha_limite", config: { expresion: "x", formato: "fecha" } });
const costo = col({ titulo: "Plan Cost $", tipo: "costo_cpm", oculta: true, config: { decimales: 2, unidad: "$", unidadAntes: true } });
const listo = col({ titulo: "Listo", tipo: "checkbox" });
const alertas = col({ titulo: "Alertas", tipo: "alertas" });
const subStatus = col({ titulo: "Status", tipo: "status", nivel: "sub", rol: "status", config: { etiquetas: [{ id: "1", texto: "Working On It", color: "#fdab3d", categoria: "en_curso" }] } });
const subFin = col({ titulo: "Done Date", tipo: "fecha", nivel: "sub", rol: "fin_real" });
const subDias = col({ titulo: "Days", tipo: "numero", nivel: "sub", config: { decimales: 0 } });

const columnas = [tipo, status, resp, cpm, limite, costo, listo, alertas, subStatus, subFin, subDias];
const grupos: Grupo[] = [
  { id: "g2", titulo: "R | Resultado", color: null, orden: 2, fase: "R" },
  { id: "g1", titulo: "L | Launch", color: null, orden: 1, fase: "L" },
];
const elementos: Elemento[] = [
  el({ id: "e2", nombre: "Cierre", grupoId: "g2", orden: 0, valores: { [tipo.id]: ["1"] } }),
  el({ id: "e1", nombre: "E1: Producto", orden: 1, valores: { [tipo.id]: ["2"], [status.id]: "3", [resp.id]: [P1, P2], [cpm.id]: { desde: "2026-12-21", hasta: "2026-12-23" }, [listo.id]: true } }),
  el({ id: "e0", nombre: "Kick off", orden: 0, valores: { [tipo.id]: ["3"] } }),
  el({ id: "s2", nombre: "Paso 2", parentId: "e1", grupoId: null, orden: 1, valores: { [subFin.id]: "2026-12-22" } }),
  el({ id: "s1", nombre: "Paso 1", parentId: "e1", grupoId: null, orden: 0, valores: { [subStatus.id]: "1", [subDias.id]: 3 } }),
];
// Lo que la pantalla calcula (fórmulas y costos): llega por valorDe.
const calculado: Record<string, unknown> = { [`e1:${limite.id}`]: "2026-12-23", [`e1:${costo.id}`]: 1234.5678 };
const datos: DatosExportacion = {
  tablero: { nombre: "FI Simplificar", codigo: "PM-2701" },
  grupos, columnas, elementos,
  valorDe: (e, c) => calculado[`${e.id}:${c.id}`] ?? e.valores[c.id],
  ctx: { nombrePersona: (id) => ({ [P1]: "Luis Coronado", [P2]: "Daniela Alvarez" } as Record<string, string>)[id] },
  hoy: "2026-12-28",
};

describe("exportar a Excel · celdas", () => {
  it("fechas y números como fecha y número; CPM en dos; resto como texto", () => {
    expect(celdasDe(cpm, { desde: "2026-12-23", hasta: "2026-12-21" })).toEqual([{ fecha: "2026-12-21" }, { fecha: "2026-12-23" }]);
    expect(celdasDe(cpm, null)).toEqual([null, null]);
    expect(celdasDe(limite, "2026-12-23")).toEqual([{ fecha: "2026-12-23" }]);
    expect(celdasDe(costo, 1234.5678)).toEqual([1234.57]);
    expect(celdasDe(subDias, "3")).toEqual([3]);
    expect(celdasDe(tipo, ["2"])).toEqual(["Entregable"]);
    expect(celdasDe(status, "3")).toEqual(["Done"]);
    expect(celdasDe(resp, [P1, P2], datos.ctx)).toEqual(["Luis Coronado, Daniela Alvarez"]);
    expect(celdasDe(listo, true)).toEqual(["Sí"]);
    expect(celdasDe(listo, false)).toEqual([null]);
    expect(celdasDe(status, undefined)).toEqual([null]);
  });

  it("columnas: todas (también ocultas) menos Alertas; el CPM ocupa dos encabezados", () => {
    expect(columnasExportables(columnas, "item").map((c) => c.titulo)).toEqual(["Type", "Status", "Responsible", "CPM", "Limit Date", "Plan Cost $", "Listo"]);
    expect(encabezadosDe(cpm)).toEqual(["CPM desde", "CPM hasta"]);
  });

  it("entregables: solo los de Tipo «Entregable», en el orden de la pantalla", () => {
    expect(entregablesDe(datos).map((e) => e.id)).toEqual(["e1"]);
    expect(entregablesDe({ ...datos, columnas: [status] })).toEqual([]);
  });
});

describe("exportar a Excel · hojas", () => {
  it("todo el tablero: Elementos y Subelementos, por grupo y orden", () => {
    const [items, subs, ...resto] = hojasExportacion(datos, { tipo: "todo" });
    expect(resto).toEqual([]);
    expect(items.nombre).toBe("Elementos");
    expect(items.encabezado).toBe(3);
    expect(items.filas[0]).toEqual(["PM-2701 · FI Simplificar · descargado el 28/12/2026"]);
    expect(items.filas[2]).toEqual(["Grupo", "Elemento", "Type", "Status", "Responsible", "CPM desde", "CPM hasta", "Limit Date", "Plan Cost $", "Listo"]);
    expect(items.filas.slice(3).map((f) => f[1])).toEqual(["Kick off", "E1: Producto", "Cierre"]);
    expect(items.filas[4]).toEqual([
      "L | Launch", "E1: Producto", "Entregable", "Done", "Luis Coronado, Daniela Alvarez", { fecha: "2026-12-21" }, { fecha: "2026-12-23" }, { fecha: "2026-12-23" }, 1234.57, "Sí",
    ]);
    expect(subs.nombre).toBe("Subelementos");
    expect(subs.filas[2]).toEqual(["Grupo", "Elemento", "Subelemento", "Status", "Done Date", "Days"]);
    expect(subs.filas.slice(3)).toEqual([
      ["L | Launch", "E1: Producto", "Paso 1", "Working On It", null, 3],
      ["L | Launch", "E1: Producto", "Paso 2", null, { fecha: "2026-12-22" }, null],
    ]);
  });

  it("sin subelementos no sale la hoja Subelementos", () => {
    const hojas = hojasExportacion({ ...datos, elementos: elementos.filter((e) => !e.parentId) }, { tipo: "todo" });
    expect(hojas.map((h) => h.nombre)).toEqual(["Elementos"]);
  });

  it("un entregable: sus datos (Campo · Valor) y la tabla de sus pasos", () => {
    const [hoja, ...resto] = hojasExportacion(datos, { tipo: "elemento", elementoId: "e1" });
    expect(resto).toEqual([]);
    expect(hoja.nombre).toBe("E1: Producto");
    expect(hoja.filas[0]).toEqual(["PM-2701 · FI Simplificar — E1: Producto · descargado el 28/12/2026"]);
    expect(hoja.filas.slice(2, 8)).toEqual([
      ["Campo", "Valor"], ["Grupo", "L | Launch"], ["Elemento", "E1: Producto"], ["Type", "Entregable"], ["Status", "Done"], ["Responsible", "Luis Coronado, Daniela Alvarez"],
    ]);
    expect(hoja.filas).toContainEqual(["CPM desde", { fecha: "2026-12-21" }]);
    expect(hoja.filas).toContainEqual(["CPM hasta", { fecha: "2026-12-23" }]);
    const i = hoja.filas.findIndex((f) => f[0] === "Subelementos (2)");
    expect(i).toBeGreaterThan(0);
    expect(hoja.negritas).toEqual([1, i + 1, i + 2]);
    expect(hoja.filas.slice(i + 1)).toEqual([["Subelemento", "Status", "Done Date", "Days"], ["Paso 1", "Working On It", null, 3], ["Paso 2", null, { fecha: "2026-12-22" }, null]]);
  });

  it("un elemento que no existe (o un subelemento) no arma hojas", () => {
    expect(hojasExportacion(datos, { tipo: "elemento", elementoId: "nada" })).toEqual([]);
    expect(hojasExportacion(datos, { tipo: "elemento", elementoId: "s1" })).toEqual([]);
  });

  it("nombre del archivo sin caracteres que Windows no acepta", () => {
    expect(nombreArchivoExportacion(datos.tablero, "2026-12-28")).toBe("PM-2701 FI Simplificar - 2026-12-28.xlsx");
    expect(nombreArchivoExportacion(datos.tablero, "2026-12-28", { nombre: "E2: FACT / FactFast 2.0?" })).toBe("PM-2701 FI Simplificar - E2 FACT FactFast 2.0 - 2026-12-28.xlsx");
    expect(nombreArchivoExportacion({ nombre: "ROAD🚛", codigo: null }, "2026-12-28")).toBe("ROAD🚛 - 2026-12-28.xlsx");
  });
});
