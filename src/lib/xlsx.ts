// Generador mínimo de archivos Excel (.xlsx), sin dependencias (pedido 2026-12-28: «Descargar en Excel» del tablero).
// Un .xlsx es un .zip con XML adentro (Office Open XML). Aquí se arma con lo justo: hojas con texto, números y fechas,
// fila de encabezados en negrita, congelada y con autofiltro, filas en negrita y anchos de columna. El .zip va SIN comprimir
// (método «store»), que Excel abre igual. Se evitó una librería (exceljs) porque trae dependencias con avisos de seguridad.
// Puro: corre en el navegador y en las pruebas.

/** Una celda: texto, número, fecha (AAAA-MM-DD) o vacía. */
export type CeldaXlsx = string | number | { fecha: string } | null;

export interface HojaXlsx {
  nombre: string;
  filas: CeldaXlsx[][];
  /** Ancho de cada columna (en caracteres). */
  anchos?: number[];
  /** Fila de encabezados (1 = la primera): va en negrita con fondo, queda congelada y lleva autofiltro. */
  encabezado?: number;
  /** Otras filas en negrita (1 = la primera), p. ej. el título. */
  negritas?: number[];
}

// ── ZIP (sin comprimir) ──────────────────────────────────────────────────────

const TABLA_CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

export function crc32(datos: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < datos.length; i++) c = TABLA_CRC[(c ^ datos[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** Un .zip con estos archivos, sin comprimir. */
export function zipSinComprimir(archivos: { ruta: string; datos: Uint8Array }[]): Uint8Array {
  const cod = new TextEncoder();
  const partes: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let desplazamiento = 0;
  // Fecha y hora fijas (1-ene-2024 00:00, formato DOS): el contenido no depende de cuándo se generó.
  const HORA = 0, FECHA = ((2024 - 1980) << 9) | (1 << 5) | 1;
  for (const a of archivos) {
    const nombre = cod.encode(a.ruta);
    const crc = crc32(a.datos);
    const local = new Uint8Array(30 + nombre.length);
    const v = new DataView(local.buffer);
    v.setUint32(0, 0x04034b50, true); v.setUint16(4, 20, true); v.setUint16(6, 0x0800, true); v.setUint16(8, 0, true);
    v.setUint16(10, HORA, true); v.setUint16(12, FECHA, true); v.setUint32(14, crc, true);
    v.setUint32(18, a.datos.length, true); v.setUint32(22, a.datos.length, true); v.setUint16(26, nombre.length, true); v.setUint16(28, 0, true);
    local.set(nombre, 30);
    const cen = new Uint8Array(46 + nombre.length);
    const w = new DataView(cen.buffer);
    w.setUint32(0, 0x02014b50, true); w.setUint16(4, 20, true); w.setUint16(6, 20, true); w.setUint16(8, 0x0800, true); w.setUint16(10, 0, true);
    w.setUint16(12, HORA, true); w.setUint16(14, FECHA, true); w.setUint32(16, crc, true);
    w.setUint32(20, a.datos.length, true); w.setUint32(24, a.datos.length, true); w.setUint16(28, nombre.length, true);
    w.setUint32(42, desplazamiento, true);
    cen.set(nombre, 46);
    partes.push(local, a.datos);
    central.push(cen);
    desplazamiento += local.length + a.datos.length;
  }
  const tamCentral = central.reduce((s, c) => s + c.length, 0);
  const fin = new Uint8Array(22);
  const f = new DataView(fin.buffer);
  f.setUint32(0, 0x06054b50, true); f.setUint16(8, archivos.length, true); f.setUint16(10, archivos.length, true);
  f.setUint32(12, tamCentral, true); f.setUint32(16, desplazamiento, true);
  const todo = [...partes, ...central, fin];
  const salida = new Uint8Array(todo.reduce((s, p) => s + p.length, 0));
  let i = 0;
  for (const p of todo) { salida.set(p, i); i += p.length; }
  return salida;
}

// ── Hojas ────────────────────────────────────────────────────────────────────

/** Escapa texto para XML y quita los caracteres de control que XML no admite. */
export function escaparXml(s: string): string {
  return s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, "")
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/** Letra(s) de la columna: 0 → A, 25 → Z, 26 → AA. */
export function letraColumna(i: number): string {
  let s = "";
  for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
}

/** Número de serie de Excel de una fecha AAAA-MM-DD (días desde el 30-dic-1899); null si no es fecha. */
export function serialFecha(fecha: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(fecha);
  if (!m) return null;
  const t = Date.UTC(+m[1], +m[2] - 1, +m[3]);
  return Number.isNaN(t) ? null : Math.round((t - Date.UTC(1899, 11, 30)) / 864e5);
}

/** Un nombre de hoja que Excel acepta (máx. 31, sin : \ / ? * [ ]) y que no se repite con `usados` (se agrega a la lista). */
export function nombreHoja(nombre: string, usados: string[]): string {
  const base = nombre.replace(/[:\\/?*[\]]/g, " ").replace(/\s+/g, " ").replace(/^'+|'+$/g, "").trim().slice(0, 31) || "Hoja";
  let n = base, k = 2;
  while (usados.some((u) => u.toLowerCase() === n.toLowerCase())) n = `${base.slice(0, 31 - String(k).length - 1)} ${k++}`;
  usados.push(n);
  return n;
}

// Estilos (índices de cellXfs en styles.xml): 0 normal · 1 encabezado · 2 negrita · 3 fecha · 4 fecha en negrita.
const S_ENCAB = 1, S_NEGRITA = 2, S_FECHA = 3, S_FECHA_NEGRITA = 4;

function xmlHoja(h: HojaXlsx): string {
  const negritas = new Set(h.negritas ?? []);
  const columnas = Math.max(0, ...h.filas.map((f) => f.length));
  const filas = h.filas.map((fila, r) => {
    const nr = r + 1;
    const esEncab = h.encabezado === nr;
    const negrita = negritas.has(nr);
    const celdas = fila.map((v, c) => {
      if (v === null || v === "" || (typeof v === "number" && !Number.isFinite(v))) return "";
      const ref = `${letraColumna(c)}${nr}`;
      if (typeof v === "number") return `<c r="${ref}"${esEncab ? ` s="${S_ENCAB}"` : negrita ? ` s="${S_NEGRITA}"` : ""}><v>${v}</v></c>`;
      if (typeof v === "object") {
        const serial = serialFecha(v.fecha);
        if (serial !== null) return `<c r="${ref}" s="${negrita || esEncab ? S_FECHA_NEGRITA : S_FECHA}"><v>${serial}</v></c>`;
        v = v.fecha;
      }
      const s = esEncab ? ` s="${S_ENCAB}"` : negrita ? ` s="${S_NEGRITA}"` : "";
      return `<c r="${ref}" t="inlineStr"${s}><is><t xml:space="preserve">${escaparXml(v)}</t></is></c>`;
    }).join("");
    return `<row r="${nr}">${celdas}</row>`;
  }).join("");
  const vista = h.encabezado
    ? `<sheetViews><sheetView workbookViewId="0"><pane ySplit="${h.encabezado}" topLeftCell="A${h.encabezado + 1}" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>`
    : `<sheetViews><sheetView workbookViewId="0"/></sheetViews>`;
  const anchos = h.anchos?.length
    ? `<cols>${h.anchos.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${Math.max(4, Math.min(80, w))}" customWidth="1"/>`).join("")}</cols>`
    : "";
  const filtro = h.encabezado && columnas > 0 ? `<autoFilter ref="${rangoFiltro(h)}"/>` : "";
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>`
    + `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">`
    + `${vista}<sheetFormatPr defaultRowHeight="15"/>${anchos}<sheetData>${filas}</sheetData>${filtro}</worksheet>`;
}

function rangoFiltro(h: HojaXlsx): string {
  const columnas = Math.max(1, ...h.filas.map((f) => f.length));
  const ultima = Math.max(h.encabezado ?? 1, h.filas.length);
  return `A${h.encabezado}:${letraColumna(columnas - 1)}${ultima}`;
}

const ESTILOS = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>`
  + `<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">`
  + `<numFmts count="1"><numFmt numFmtId="164" formatCode="dd/mm/yyyy"/></numFmts>`
  + `<fonts count="3"><font><sz val="10"/><name val="Arial"/></font><font><b/><sz val="10"/><color rgb="FFFFFFFF"/><name val="Arial"/></font><font><b/><sz val="10"/><name val="Arial"/></font></fonts>`
  + `<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>`
  + `<fill><patternFill patternType="solid"><fgColor rgb="FF1F3864"/><bgColor indexed="64"/></patternFill></fill></fills>`
  + `<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>`
  + `<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>`
  + `<cellXfs count="5">`
  + `<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>`
  + `<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/>`
  + `<xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/>`
  + `<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>`
  + `<xf numFmtId="164" fontId="2" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1"/>`
  + `</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;

/** Los archivos (ruta → XML) del libro; `libroXlsx` los empaca en el .zip. */
export function partesXlsx(hojas: HojaXlsx[]): { ruta: string; xml: string }[] {
  const lista = hojas.length ? hojas : [{ nombre: "Hoja1", filas: [] }];
  const usados: string[] = [];
  const nombres = lista.map((h) => nombreHoja(h.nombre, usados));
  const ns = `xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"`;
  const filtros = lista.flatMap((h, i) => h.encabezado && h.filas.length
    ? [`<definedName name="_xlnm._FilterDatabase" localSheetId="${i}" hidden="1">'${escaparXml(nombres[i].replace(/'/g, "''"))}'!${rangoFiltro(h).replace(/([A-Z]+)(\d+)/g, "$$$1$$$2")}</definedName>`]
    : []);
  return [
    {
      ruta: "[Content_Types].xml",
      xml: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">`
        + `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>`
        + `<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>`
        + `<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>`
        + lista.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join("")
        + `</Types>`,
    },
    {
      ruta: "_rels/.rels",
      xml: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">`
        + `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    },
    {
      ruta: "xl/workbook.xml",
      xml: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook ${ns}><bookViews><workbookView/></bookViews><sheets>`
        + nombres.map((n, i) => `<sheet name="${escaparXml(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")
        + `</sheets>${filtros.length ? `<definedNames>${filtros.join("")}</definedNames>` : ""}</workbook>`,
    },
    {
      ruta: "xl/_rels/workbook.xml.rels",
      xml: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">`
        + lista.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join("")
        + `<Relationship Id="rId${lista.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`,
    },
    { ruta: "xl/styles.xml", xml: ESTILOS },
    ...lista.map((h, i) => ({ ruta: `xl/worksheets/sheet${i + 1}.xml`, xml: xmlHoja(h) })),
  ];
}

/** El libro de Excel (.xlsx) con estas hojas, listo para descargar. */
export function libroXlsx(hojas: HojaXlsx[]): Uint8Array {
  const cod = new TextEncoder();
  return zipSinComprimir(partesXlsx(hojas).map((p) => ({ ruta: p.ruta, datos: cod.encode(p.xml) })));
}

export const TIPO_XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
