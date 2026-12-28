import { describe, expect, it } from "vitest";
import { crc32, escaparXml, letraColumna, libroXlsx, nombreHoja, partesXlsx, serialFecha, zipSinComprimir } from "./xlsx";

const cod = new TextEncoder();
const dec = new TextDecoder();

/** Lee un .zip sin comprimir (lo que arma zipSinComprimir): ruta → texto. Recorre el directorio central, como Excel. */
function leerZip(z: Uint8Array): Map<string, string> {
  const v = new DataView(z.buffer, z.byteOffset, z.byteLength);
  const fin = z.length - 22;
  expect(v.getUint32(fin, true)).toBe(0x06054b50);
  const n = v.getUint16(fin + 10, true);
  let p = v.getUint32(fin + 16, true);
  const out = new Map<string, string>();
  for (let i = 0; i < n; i++) {
    expect(v.getUint32(p, true)).toBe(0x02014b50);
    const tam = v.getUint32(p + 20, true), largo = v.getUint16(p + 28, true), local = v.getUint32(p + 42, true);
    const crc = v.getUint32(p + 16, true);
    const ruta = dec.decode(z.subarray(p + 46, p + 46 + largo));
    expect(v.getUint32(local, true)).toBe(0x04034b50);
    const inicio = local + 30 + v.getUint16(local + 26, true) + v.getUint16(local + 28, true);
    const datos = z.subarray(inicio, inicio + tam);
    expect(crc32(datos)).toBe(crc);
    out.set(ruta, dec.decode(datos));
    p += 46 + largo + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
  }
  return out;
}

describe("xlsx · piezas", () => {
  it("crc32 da el valor de referencia", () => {
    expect(crc32(cod.encode("123456789"))).toBe(0xcbf43926);
    expect(crc32(new Uint8Array())).toBe(0);
  });

  it("letras de columna", () => {
    expect([0, 1, 25, 26, 27, 51, 52, 701, 702].map(letraColumna)).toEqual(["A", "B", "Z", "AA", "AB", "AZ", "BA", "ZZ", "AAA"]);
  });

  it("serial de fecha de Excel", () => {
    expect(serialFecha("1900-01-01")).toBe(2); // Excel cuenta el 29-feb-1900 que no existió: desde el 1-mar-1900 coincide
    expect(serialFecha("2026-01-01")).toBe(46023);
    expect(serialFecha("2026-12-21")).toBe(46377);
    expect(serialFecha("21/12/2026")).toBeNull();
  });

  it("escapa XML y quita caracteres de control", () => {
    expect(escaparXml(`A & B <c> "d"\u0001\u0007`)).toBe("A &amp; B &lt;c&gt; &quot;d&quot;");
    expect(escaparXml("ñ — ¿Qué?\n")).toBe("ñ — ¿Qué?\n");
  });

  it("nombres de hoja válidos y sin repetir", () => {
    const usados: string[] = [];
    expect(nombreHoja("E2: FACT / FactFast [2.0]?", usados)).toBe("E2 FACT FactFast 2.0");
    expect(nombreHoja("Una hoja con un nombre larguísimo de más de 31", usados)).toHaveLength(31);
    expect(nombreHoja("elementos", usados)).toBe("elementos");
    expect(nombreHoja("Elementos", usados)).toBe("Elementos 2");
    expect(nombreHoja("   ", usados)).toBe("Hoja");
  });
});

describe("xlsx · libro", () => {
  it("el zip trae cada archivo con su contenido y CRC", () => {
    const z = zipSinComprimir([{ ruta: "a.txt", datos: cod.encode("hola") }, { ruta: "b/ñ.xml", datos: cod.encode("<x/>") }]);
    const m = leerZip(z);
    expect([...m.keys()]).toEqual(["a.txt", "b/ñ.xml"]);
    expect(m.get("b/ñ.xml")).toBe("<x/>");
  });

  it("arma las partes del libro: hojas, estilos, encabezado congelado y autofiltro", () => {
    const z = libroXlsx([
      {
        nombre: "Elementos", encabezado: 3, negritas: [1], anchos: [10, 30],
        filas: [["PM-2701 · Título"], [], ["ID", "Nombre", "CPM desde", "Hrs"], ["PM-2701-1", "Paso & <uno>", { fecha: "2026-12-21" }, 2.5], ["x", null, { fecha: "mal" }, Number.NaN]],
      },
      { nombre: "Subelementos", filas: [] },
    ]);
    const m = leerZip(z);
    expect([...m.keys()]).toEqual([
      "[Content_Types].xml", "_rels/.rels", "xl/workbook.xml", "xl/_rels/workbook.xml.rels", "xl/styles.xml", "xl/worksheets/sheet1.xml", "xl/worksheets/sheet2.xml",
    ]);
    const wb = m.get("xl/workbook.xml")!;
    expect(wb).toContain(`<sheet name="Elementos" sheetId="1" r:id="rId1"/>`);
    expect(wb).toContain(`<sheet name="Subelementos" sheetId="2" r:id="rId2"/>`);
    expect(wb).toContain(`<definedName name="_xlnm._FilterDatabase" localSheetId="0" hidden="1">'Elementos'!$A$3:$D$5</definedName>`);
    const h1 = m.get("xl/worksheets/sheet1.xml")!;
    expect(h1).toContain(`<pane ySplit="3" topLeftCell="A4" activePane="bottomLeft" state="frozen"/>`);
    expect(h1).toContain(`<autoFilter ref="A3:D5"/>`);
    expect(h1).toContain(`<col min="2" max="2" width="30" customWidth="1"/>`);
    expect(h1).toContain(`<c r="A1" t="inlineStr" s="2"><is><t xml:space="preserve">PM-2701 · Título</t></is></c>`);
    expect(h1).toContain(`<c r="B3" t="inlineStr" s="1">`);
    expect(h1).toContain(`<c r="B4" t="inlineStr"><is><t xml:space="preserve">Paso &amp; &lt;uno&gt;</t></is></c>`);
    expect(h1).toContain(`<c r="C4" s="3"><v>46377</v></c>`);
    expect(h1).toContain(`<c r="D4"><v>2.5</v></c>`);
    // Fecha mala → texto; vacío y NaN → sin celda
    expect(h1).toContain(`<c r="C5" t="inlineStr"><is><t xml:space="preserve">mal</t></is></c>`);
    expect(h1).not.toContain(`r="B5"`);
    expect(h1).not.toContain(`r="D5"`);
    expect(m.get("xl/worksheets/sheet2.xml")).not.toContain("autoFilter");
    expect(m.get("[Content_Types].xml")).toContain(`/xl/worksheets/sheet2.xml`);
  });

  it("sin hojas, arma una vacía (Excel no abre un libro sin hojas)", () => {
    expect(partesXlsx([]).map((p) => p.ruta)).toContain("xl/worksheets/sheet1.xml");
  });
});
