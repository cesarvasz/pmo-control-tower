// «⬇ Excel» del tablero (pedido 2026-12-28): descargar TODO el tablero, o solo UN entregable, en un Excel.
// Puro: arma las hojas (lib/xlsx.ts las convierte en el archivo). Los valores son los MISMOS que muestra la pantalla: llega `valorDe`
// (valorDeCelda: fórmulas, espejos y columnas «Calculada por la app» ya calculadas) y cada celda se convierte según su tipo:
// fechas y números como fecha y número de Excel (se pueden filtrar y sumar), el CPM (timeline) en dos columnas (desde / hasta), el resto
// como el texto que se ve. Van todas las columnas, también las ocultas (es una descarga completa), menos la de Alertas (solo es un aviso).
// Solo lo que el usuario ve: los elementos que llegan son los de su vista («Solo lo mío» ya viene recortado por el servidor).
//
// Formato:
// - Todo el tablero: hoja «Elementos» (Grupo · Elemento · columnas de elemento) y hoja «Subelementos» (Grupo · Elemento · Subelemento ·
//   columnas de subelemento), cada una con encabezado congelado y autofiltro.
// - Un entregable: una hoja con sus datos (Campo · Valor) y debajo la tabla de sus subelementos (los pasos).

import type { CeldaXlsx, HojaXlsx } from "@/lib/xlsx";
import { columnasDe, porOrden, textoCelda, type Columna, type Elemento, type Grupo, type Tablero } from "./tablero";
import { tipoColumna } from "./tipos-columna";
import type { ContextoValor } from "./tipos-columna/tipo";
import { fechaValida } from "./tipos-columna/tipo";
import { eligioEntregable } from "./pasos-entregable";

export type AlcanceExportacion = { tipo: "todo" } | { tipo: "elemento"; elementoId: string };

export interface DatosExportacion {
  tablero: Pick<Tablero, "nombre" | "codigo">;
  grupos: Grupo[];
  columnas: Columna[];
  elementos: Elemento[];
  /** El valor de la celda como lo ve la pantalla (valorDeCelda). */
  valorDe(e: Elemento, c: Columna): unknown;
  ctx: ContextoValor;
  /** Hoy (AAAA-MM-DD), para el título y el nombre del archivo. */
  hoy: string;
}

/** Tipos cuyo valor es un número (se exporta como número, redondeado a sus decimales). */
const NUMERICOS = new Set(["numero", "costo_cpm", "costo_horas", "horas_plan"]);

/** Las columnas que se exportan de un nivel: todas (ocultas incluidas), en su orden, menos Alertas. */
export function columnasExportables(columnas: Columna[], nivel: "item" | "sub"): Columna[] {
  return columnasDe(columnas, nivel, true).filter((c) => c.tipo !== "alertas");
}

/** Los encabezados de una columna: el CPM (timeline) ocupa dos. */
export function encabezadosDe(c: Columna): string[] {
  return c.tipo === "timeline" ? [`${c.titulo} desde`, `${c.titulo} hasta`] : [c.titulo];
}

function redondear(n: number, decimales: number): number {
  const f = 10 ** decimales;
  return Math.round(n * f) / f;
}

/** Las celdas de Excel de un valor (dos para el CPM). */
export function celdasDe(c: Columna, valor: unknown, ctx: ContextoValor = {}): CeldaXlsx[] {
  const tipo = tipoColumna(c.tipo);
  if (c.tipo === "timeline") {
    const v = tipo ? tipo.valor.validar(valor, tipo.config.validar(c.config)) as { desde: string; hasta: string } | null : null;
    return v ? [{ fecha: v.desde }, { fecha: v.hasta }] : [null, null];
  }
  if (valor === undefined || valor === null || !tipo) return [null];
  const config = tipo.config.validar(c.config) as { formato?: string; decimales?: number };
  const v = tipo.valor.validar(valor, config);
  if (v === null) return [null];
  const formato = c.tipo === "formula" ? config.formato : undefined;
  if (c.tipo === "fecha" || formato === "fecha") { const f = fechaValida(v); return [f ? { fecha: f } : null]; }
  if (NUMERICOS.has(c.tipo) || formato === "numero") return [typeof v === "number" ? redondear(v, config.decimales ?? 2) : null];
  if (c.tipo === "checkbox") return [v ? "Sí" : null];
  const texto = textoCelda(c, valor, ctx);
  return [texto || null];
}

/** Los elementos (no subelementos) cuyo Tipo es «Entregable», en el orden de la pantalla (grupo y orden). */
export function entregablesDe(datos: Pick<DatosExportacion, "columnas" | "elementos" | "grupos">): Elemento[] {
  const colTipo = datos.columnas.find((c) => c.nivel === "item" && c.rol === "tipo_elemento");
  if (!colTipo) return [];
  return elementosEnOrden(datos).filter((e) => eligioEntregable(colTipo, e.valores[colTipo.id]));
}

/** Los elementos (no subelementos) en el orden de la pantalla: por grupo y, dentro, por su orden. Sin grupo, al final. */
export function elementosEnOrden(datos: Pick<DatosExportacion, "elementos" | "grupos">): Elemento[] {
  const ordenGrupo = new Map([...datos.grupos].sort(porOrden).map((g, i) => [g.id, i]));
  return datos.elementos.filter((e) => !e.parentId).sort((a, b) =>
    (ordenGrupo.get(a.grupoId ?? "") ?? Infinity) - (ordenGrupo.get(b.grupoId ?? "") ?? Infinity) || porOrden(a, b));
}

const subelementosDe = (datos: Pick<DatosExportacion, "elementos">, padreId: string) =>
  datos.elementos.filter((e) => e.parentId === padreId).sort(porOrden);

const nombreDelTablero = (t: DatosExportacion["tablero"]) => (t.codigo ? `${t.codigo} · ${t.nombre}` : t.nombre);
const fechaTitulo = (hoy: string) => { const [a, m, d] = hoy.split("-"); return `${d}/${m}/${a}`; };

/** Ancho (en caracteres) de cada columna: el texto más largo de la columna, entre 8 y 60. */
function anchos(filas: CeldaXlsx[][], desde: number): number[] {
  const n = Math.max(0, ...filas.map((f) => f.length));
  return Array.from({ length: n }, (_, i) => {
    const largo = Math.max(0, ...filas.slice(desde).map((f) => {
      const v = f[i];
      return v === null || v === undefined ? 0 : typeof v === "object" ? 10 : String(v).length;
    }));
    return Math.max(8, Math.min(60, largo + 2));
  });
}

function filaDeValores(datos: DatosExportacion, e: Elemento, columnas: Columna[]): CeldaXlsx[] {
  return columnas.flatMap((c) => celdasDe(c, datos.valorDe(e, c), datos.ctx));
}

/** Las hojas del Excel según lo que se eligió descargar. */
export function hojasExportacion(datos: DatosExportacion, alcance: AlcanceExportacion): HojaXlsx[] {
  const grupoPorId = new Map(datos.grupos.map((g) => [g.id, g.titulo]));
  const colsItem = columnasExportables(datos.columnas, "item");
  const colsSub = columnasExportables(datos.columnas, "sub");
  const encItem = colsItem.flatMap(encabezadosDe);
  const encSub = colsSub.flatMap(encabezadosDe);
  const titulo = (extra?: string) => [`${nombreDelTablero(datos.tablero)}${extra ? ` — ${extra}` : ""} · descargado el ${fechaTitulo(datos.hoy)}`];

  if (alcance.tipo === "elemento") {
    const e = datos.elementos.find((x) => x.id === alcance.elementoId && !x.parentId);
    if (!e) return [];
    const filas: CeldaXlsx[][] = [titulo(e.nombre), [], ["Campo", "Valor"], ["Grupo", grupoPorId.get(e.grupoId ?? "") ?? null], ["Elemento", e.nombre]];
    for (const c of colsItem) {
      const celdas = celdasDe(c, datos.valorDe(e, c), datos.ctx);
      encabezadosDe(c).forEach((h, i) => filas.push([h, celdas[i] ?? null]));
    }
    const subs = subelementosDe(datos, e.id);
    const negritas = [1];
    if (subs.length) {
      filas.push([], [`Subelementos (${subs.length})`]);
      negritas.push(filas.length);
      filas.push(["Subelemento", ...encSub]);
      negritas.push(filas.length);
      for (const s of subs) filas.push([s.nombre, ...filaDeValores(datos, s, colsSub)]);
    }
    return [{ nombre: e.nombre, filas, encabezado: 3, negritas, anchos: anchos(filas, 2) }];
  }

  const items = elementosEnOrden(datos);
  const filasItems: CeldaXlsx[][] = [titulo(), [], ["Grupo", "Elemento", ...encItem]];
  for (const e of items) filasItems.push([grupoPorId.get(e.grupoId ?? "") ?? null, e.nombre, ...filaDeValores(datos, e, colsItem)]);
  const hojas: HojaXlsx[] = [{ nombre: "Elementos", filas: filasItems, encabezado: 3, negritas: [1], anchos: anchos(filasItems, 2) }];

  const filasSubs: CeldaXlsx[][] = [titulo(), [], ["Grupo", "Elemento", "Subelemento", ...encSub]];
  for (const e of items) for (const s of subelementosDe(datos, e.id)) {
    filasSubs.push([grupoPorId.get(e.grupoId ?? "") ?? null, e.nombre, s.nombre, ...filaDeValores(datos, s, colsSub)]);
  }
  if (filasSubs.length > 3) hojas.push({ nombre: "Subelementos", filas: filasSubs, encabezado: 3, negritas: [1], anchos: anchos(filasSubs, 2) });
  return hojas;
}

/** El nombre del archivo: «PM-2701 FI Simplificar Backoffice - 2026-12-28.xlsx» (o con el entregable). Sin caracteres que Windows no acepta. */
export function nombreArchivoExportacion(tablero: DatosExportacion["tablero"], hoy: string, elemento?: Pick<Elemento, "nombre"> | null): string {
  const partes = [tablero.codigo ? `${tablero.codigo} ${tablero.nombre}` : tablero.nombre, elemento?.nombre, hoy].filter((p): p is string => !!p);
  const limpio = partes.map((p) => p.replace(/[<>:"/\\|?*\u0000-\u001f]/g, " ").replace(/\s+/g, " ").trim()).filter(Boolean).join(" - ");
  return `${limpio.slice(0, 150).trim() || "Tablero"}.xlsx`;
}
