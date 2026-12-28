import { deflateRawSync, inflateRawSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { archivoDelZip, decodificarEntidades, textoDeDocumentXml, textoDeDocx, textoDeSubtitulos, textoPlano } from "./minutas-texto";

const inflar = (d: Uint8Array) => new Uint8Array(inflateRawSync(d));
const utf8 = (s: string) => new TextEncoder().encode(s);

/** Un ZIP mínimo (sin CRC: el lector no lo revisa). `metodo` 0 = sin comprimir, 8 = deflate. */
function zip(entradas: { ruta: string; texto: string; metodo: 0 | 8 }[], comentario = ""): Uint8Array {
  const locales: Uint8Array[] = [];
  const centrales: Uint8Array[] = [];
  let desplazamiento = 0;
  for (const e of entradas) {
    const nombre = utf8(e.ruta);
    const crudo = utf8(e.texto);
    const datos = e.metodo === 8 ? new Uint8Array(deflateRawSync(crudo)) : crudo;
    const local = new Uint8Array(30 + nombre.length + datos.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(8, e.metodo, true);
    lv.setUint32(18, datos.length, true);
    lv.setUint32(22, crudo.length, true);
    lv.setUint16(26, nombre.length, true);
    local.set(nombre, 30);
    local.set(datos, 30 + nombre.length);
    const central = new Uint8Array(46 + nombre.length);
    const cv = new DataView(central.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(10, e.metodo, true);
    cv.setUint32(20, datos.length, true);
    cv.setUint32(24, crudo.length, true);
    cv.setUint16(28, nombre.length, true);
    cv.setUint32(42, desplazamiento, true);
    central.set(nombre, 46);
    locales.push(local);
    centrales.push(central);
    desplazamiento += local.length;
  }
  const tamCentral = centrales.reduce((s, c) => s + c.length, 0);
  const coment = utf8(comentario);
  const fin = new Uint8Array(22 + coment.length);
  const fv = new DataView(fin.buffer);
  fv.setUint32(0, 0x06054b50, true);
  fv.setUint16(8, entradas.length, true);
  fv.setUint16(10, entradas.length, true);
  fv.setUint32(12, tamCentral, true);
  fv.setUint32(16, desplazamiento, true);
  fv.setUint16(20, coment.length, true);
  fin.set(coment, 22);
  const total = new Uint8Array(desplazamiento + tamCentral + fin.length);
  let p = 0;
  for (const x of [...locales, ...centrales, fin]) { total.set(x, p); p += x.length; }
  return total;
}

const documento = (cuerpo: string) =>
  `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${cuerpo}</w:body></w:document>`;
const parrafo = (...runs: string[]) => `<w:p><w:pPr><w:pStyle w:val="Normal"/></w:pPr>${runs.map((r) => `<w:r><w:rPr><w:b/></w:rPr>${r}</w:r>`).join("")}</w:p>`;
const t = (texto: string) => `<w:t xml:space="preserve">${texto}</w:t>`;

describe("minutas-texto · Word (.docx)", () => {
  const xml = documento([
    parrafo(t("Reunión del 20 de diciembre")),
    parrafo(t("Andrea Morales: "), t("Buenos días, revisemos el &quot;portal&quot; &amp; los pagos.")),
    parrafo(t("Luis:"), "<w:tab/>", t("Listo"), "<w:br/>", t("seguimos")),
    "<w:p/>",
    "<w:p/>",
    "<w:p/>",
    parrafo(t("Fin &#241;&#xF1;")),
  ].join(""));

  it("saca un párrafo por línea, con tabuladores, saltos y entidades", () => {
    expect(textoDeDocumentXml(xml)).toBe(
      "Reunión del 20 de diciembre\nAndrea Morales: Buenos días, revisemos el \"portal\" & los pagos.\nLuis:\tListo\nseguimos\n\nFin ññ",
    );
  });

  it("lee el Word comprimido (deflate) y sin comprimir, entre otros archivos y con comentario al final", () => {
    for (const metodo of [0, 8] as const) {
      const d = zip([
        { ruta: "[Content_Types].xml", texto: "<Types/>", metodo },
        { ruta: "word/document.xml", texto: xml, metodo },
        { ruta: "word/styles.xml", texto: "<w:styles/>", metodo },
      ], "comentario del zip");
      expect(textoDeDocx(d, inflar)).toContain("Andrea Morales: Buenos días");
    }
  });

  it("archivoDelZip: null si la ruta no está o no es un ZIP", () => {
    const d = zip([{ ruta: "word/document.xml", texto: xml, metodo: 8 }]);
    expect(archivoDelZip(d, "word/otra.xml", inflar)).toBeNull();
    expect(archivoDelZip(utf8("esto no es un zip, es texto plano de prueba"), "word/document.xml", inflar)).toBeNull();
  });

  it("un archivo que no es Word lanza docx-ilegible", () => {
    expect(() => textoDeDocx(utf8("hola"), inflar)).toThrow("docx-ilegible");
    expect(() => textoDeDocx(zip([{ ruta: "otro.txt", texto: "x", metodo: 0 }]), inflar)).toThrow("docx-ilegible");
  });

  it("solo el texto de <w:t>: no el de campos ni atributos", () => {
    expect(textoDeDocumentXml(documento(parrafo("<w:instrText> PAGE </w:instrText>", t("visible"))))).toBe("visible");
  });
});

describe("minutas-texto · subtítulos y texto", () => {
  it("VTT de Teams: quien habla, sin números ni tiempos, y las líneas seguidas de la misma persona juntas", () => {
    const vtt = [
      "WEBVTT", "", "NOTE esto es una nota", "que sigue", "",
      "1", "00:00:01.000 --> 00:00:04.000", "<v Andrea Morales>Buenos días</v>", "",
      "2", "00:00:04.000 --> 00:00:06.000", "<v Andrea Morales>empecemos.</v>", "",
      "3", "00:00:06.000 --> 00:00:09.000", "<v Luis Herrera>Ya terminamos</v>", "el módulo de registro.", "",
    ].join("\r\n");
    expect(textoDeSubtitulos(vtt)).toBe("Andrea Morales: Buenos días empecemos.\nLuis Herrera: Ya terminamos el módulo de registro.");
  });

  it("SRT o VTT sin nombres: una línea por cada texto", () => {
    const srt = "1\n00:00:01,000 --> 00:00:02,000\nHola a todos\n\n2\n00:00:02,000 --> 00:00:04,000\n<i>Comencemos</i>\n";
    expect(textoDeSubtitulos(srt)).toBe("Hola a todos\nComencemos");
  });

  it("Zoom: «Nombre: texto» ya viene en la línea", () => {
    const vtt = "WEBVTT\n\n1\n00:00:01.000 --> 00:00:02.000\nSofía Castillo: Probamos el registro.\n\n2\n00:00:02.000 --> 00:00:03.000\nSofía Castillo: Hay 4 defectos.\n";
    expect(textoDeSubtitulos(vtt)).toBe("Sofía Castillo: Probamos el registro. Hay 4 defectos.");
  });

  it("texto plano: sin BOM, con saltos de Windows y sin espacios de más al final", () => {
    expect(textoPlano(utf8("\uFEFFLínea uno   \r\nLínea dos\r\n\r\n\r\n\r\nFin"))).toBe("Línea uno\nLínea dos\n\nFin");
  });

  it("decodificarEntidades deja lo que no conoce", () => {
    expect(decodificarEntidades("a &lt;b&gt; &nbsp; &#0; &#x1F600;")).toBe("a <b> &nbsp; &#0; 😀");
  });
});
