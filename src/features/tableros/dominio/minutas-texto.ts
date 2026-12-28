// Minutas de llamadas (2026-12-24) · sacar el texto de lo que se sube. PURO (sin I/O): lo usan el servidor al procesar y sus pruebas.
//  · Word (.docx): es un ZIP; el texto vive en word/document.xml (párrafos <w:p>, texto <w:t>, tabulador <w:tab/>, salto <w:br/>).
//    Se lee sin librerías: el ZIP a mano y la descompresión con la función que se le pase (en el servidor, zlib.inflateRawSync).
//    Así sale la transcripción que Meet guarda en Google Docs y se baja como Word (Archivo → Descargar → Microsoft Word).
//  · Subtítulos (.vtt de Meet, Teams o Zoom; .srt): sin números ni marcas de tiempo; «<v Nombre>texto</v>» → «Nombre: texto», y
//    las líneas seguidas de la misma persona en una sola.
//  · Texto (.txt): tal cual, sin la marca BOM.

/** Descomprime un bloque «deflate» crudo (método 8 del ZIP). */
export type Inflar = (datos: Uint8Array) => Uint8Array;

const FIRMA_FIN = 0x06054b50;
const FIRMA_CENTRAL = 0x02014b50;
const FIRMA_LOCAL = 0x04034b50;

/** Un archivo de adentro de un ZIP, por su ruta; null si no está o el ZIP no se entiende. */
export function archivoDelZip(zip: Uint8Array, ruta: string, inflar: Inflar): Uint8Array | null {
  if (zip.length < 22) return null;
  const v = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  // El fin del directorio central está en los últimos 22 bytes (más un comentario de hasta 64 KB).
  let fin = -1;
  for (let i = zip.length - 22; i >= Math.max(0, zip.length - 22 - 0xffff); i--) {
    if (v.getUint32(i, true) === FIRMA_FIN) { fin = i; break; }
  }
  if (fin < 0) return null;
  const entradas = v.getUint16(fin + 10, true);
  let p = v.getUint32(fin + 16, true);
  const nombres = new TextDecoder();
  for (let n = 0; n < entradas; n++) {
    if (p + 46 > zip.length || v.getUint32(p, true) !== FIRMA_CENTRAL) return null;
    const metodo = v.getUint16(p + 10, true);
    const comprimido = v.getUint32(p + 20, true);
    const largoNombre = v.getUint16(p + 28, true);
    const largoExtra = v.getUint16(p + 30, true);
    const largoComentario = v.getUint16(p + 32, true);
    const local = v.getUint32(p + 42, true);
    if (nombres.decode(zip.subarray(p + 46, p + 46 + largoNombre)) === ruta) {
      if (local + 30 > zip.length || v.getUint32(local, true) !== FIRMA_LOCAL) return null;
      const inicio = local + 30 + v.getUint16(local + 26, true) + v.getUint16(local + 28, true);
      if (inicio + comprimido > zip.length) return null;
      const datos = zip.subarray(inicio, inicio + comprimido);
      if (metodo === 0) return datos;
      if (metodo === 8) return inflar(datos);
      return null;
    }
    p += 46 + largoNombre + largoExtra + largoComentario;
  }
  return null;
}

const ENTIDADES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: "\"", apos: "'" };

export function decodificarEntidades(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#[0-9]+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === "#") {
      const n = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(n) && n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : m;
    }
    return ENTIDADES[e.toLowerCase()] ?? m;
  });
}

/** Sin espacios al final de las líneas ni más de una línea en blanco seguida. */
function ordenarLineas(texto: string): string {
  return texto.replace(/\r\n?/g, "\n").split("\n").map((l) => l.replace(/[ \t]+$/g, "")).join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

/** El texto de word/document.xml: un párrafo por línea. */
export function textoDeDocumentXml(xml: string): string {
  const lineas: string[] = [];
  let actual = "";
  let enTexto = false;
  for (const m of xml.matchAll(/<(\/?)([A-Za-z][\w:.-]*)([^>]*?)(\/?)>|([^<]+)/g)) {
    const [, cierre, etiqueta, , sola, texto] = m;
    if (texto !== undefined) {
      if (enTexto) actual += decodificarEntidades(texto);
      continue;
    }
    if (etiqueta === "w:t") { enTexto = !cierre && !sola; continue; }
    // </w:p> cierra el párrafo; <w:p/> es un párrafo vacío (una línea en blanco).
    if (etiqueta === "w:p" && (cierre || sola)) { lineas.push(actual); actual = ""; continue; }
    if (cierre) continue;
    if (etiqueta === "w:tab") actual += "\t";
    else if (etiqueta === "w:br" || etiqueta === "w:cr") actual += "\n";
  }
  if (actual) lineas.push(actual);
  return ordenarLineas(lineas.join("\n"));
}

/** El texto de un Word (.docx). Lanza "docx-ilegible" si no es un Word que se pueda leer. */
export function textoDeDocx(datos: Uint8Array, inflar: Inflar): string {
  let xml: Uint8Array | null = null;
  try {
    xml = archivoDelZip(datos, "word/document.xml", inflar);
  } catch {
    xml = null;
  }
  if (!xml) throw new Error("docx-ilegible");
  return textoDeDocumentXml(new TextDecoder().decode(xml));
}

/** Texto plano: sin la marca BOM del principio. */
export function textoPlano(datos: Uint8Array): string {
  return ordenarLineas(new TextDecoder().decode(datos).replace(/^\uFEFF/, ""));
}

const QUIEN = /^([^:\n]{1,60}):\s+(.*)$/;

/** Subtítulos (.vtt, .srt) → «Nombre: lo que dijo», una línea por cada vez que habla alguien. */
export function textoDeSubtitulos(texto: string): string {
  const salida: string[] = [];
  let enNota = false;
  for (const cruda of texto.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n").split("\n")) {
    const l = cruda.trim();
    if (!l) { enNota = false; continue; }
    if (enNota) continue;
    if (/^NOTE\b/.test(l) || /^(STYLE|REGION)$/.test(l)) { enNota = true; continue; }
    if (/^WEBVTT\b/i.test(l) || /^\d+$/.test(l) || l.includes("-->")) continue;
    // Teams y Zoom: «<v Juan Pérez>Hola</v>».
    const voz = /^<v(?:\.[^\s>]*)?\s+([^>]+)>(.*?)(?:<\/v>)?$/i.exec(l);
    const linea = decodificarEntidades((voz ? `${voz[1].trim()}: ${voz[2]}` : l).replace(/<[^>]+>/g, "")).replace(/\s+/g, " ").trim();
    if (!linea) continue;
    const yo = QUIEN.exec(linea);
    const previa = salida.length ? QUIEN.exec(salida[salida.length - 1]) : null;
    if (yo && previa && yo[1] === previa[1]) salida[salida.length - 1] += ` ${yo[2]}`;
    else if (!yo && salida.length && previa) salida[salida.length - 1] += ` ${linea}`;
    else salida.push(linea);
  }
  return salida.join("\n");
}
