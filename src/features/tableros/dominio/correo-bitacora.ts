// Correo de la bitácora (como el «email del item» de Monday): cada iniciativa (2026-12-03) y cada entregable y actividad
// de un proyecto (2026-12-10) tiene su dirección, y lo que se manda ahí aparece en su bitácora. Lógica PURA. Reglas del PMO:
//  · La dirección es la cuenta del PMO con «+» (Gmail lo entrega en la misma cuenta, sin pedir nada al admin):
//      pmo+in-120.k7f3q2@c807.com       «in-120» = el Ini ID en minúsculas
//      pmo+pm-024-007.h3m9xa@c807.com   «pm-024-007» = el ID del elemento en su proyecto (dominio/id-elemento.ts)
//    «k7f3q2» = etiqueta para que no se adivine (la calcula el servidor con una firma del elemento; ver datos/correo-bitacora.ts).
//  · Solo se aceptan remitentes de la empresa (@c807.com). Lo de fuera se reenvía desde una cuenta de la empresa.
//  · Se guarda el asunto y el texto nuevo (sin el historial citado de una respuesta) y los adjuntos.

export const LARGO_ETIQUETA = 6;
/** Letras de la etiqueta: sin las que se confunden al dictarla o copiarla (0/o, 1/l). */
export const ALFABETO_ETIQUETA = "abcdefghijkmnpqrstuvwxyz23456789";

function partes(correo: string): { local: string; dominio: string } | null {
  const m = correo.trim().toLowerCase().match(/^([^@\s+]+)@([^@\s]+)$/);
  return m ? { local: m[1], dominio: m[2] } : null;
}

/** «IN-120» → «in-120», «PM-024-007» → «pm-024-007» (lo que va en la dirección). */
export const parteDeId = (id: string) => id.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");

/** La dirección de la bitácora de un elemento por su ID (Ini ID o el ID del proyecto). `base` = la cuenta del PMO
 *  (p. ej. pmo@c807.com). null = no se puede. */
export function direccionDeBitacora(base: string, id: string, etiqueta: string): string | null {
  const b = partes(base);
  const parte = parteDeId(id);
  if (!b || !parte) return null;
  return `${b.local}+${parte}.${etiqueta}@${b.dominio}`;
}

/** El ID (en minúsculas, como va en la dirección) y la etiqueta de una dirección de bitácora de esta cuenta; null si
 *  la dirección no es de una bitácora (otra cuenta, sin «+», formato raro). */
export function leerDireccion(direccion: string, base: string): { id: string; etiqueta: string } | null {
  const b = partes(base);
  const m = direccion.trim().toLowerCase().match(new RegExp(`^([^@\\s+]+)\\+([a-z0-9-]+)\\.([${ALFABETO_ETIQUETA}]{${LARGO_ETIQUETA}})@([^@\\s]+)$`));
  if (!b || !m || m[1] !== b.local || m[4] !== b.dominio) return null;
  return { id: m[2], etiqueta: m[3] };
}

/** Dónde buscar el ID de una dirección: su número final («007») y lo de antes («pm-024»), que en un proyecto es su código.
 *  null = no termina en número (no es de ningún elemento). */
export function piezasDeId(id: string): { prefijo: string; numero: string } | null {
  const m = id.match(/^(.*?)-?(\d+)$/);
  return m ? { prefijo: m[1].replace(/-+$/, ""), numero: m[2] } : null;
}

/** Todas las direcciones que aparecen en un texto de encabezado («Ana <ana@x.com>, pmo+in-1.abc@x.com»). */
export function direccionesEn(texto: string): string[] {
  return [...new Set((texto.match(/[^\s<>,;:"'()[\]]+@[^\s<>,;:"'()[\]]+/g) ?? []).map((d) => d.toLowerCase()))];
}

/** ¿Este remitente puede escribir en la bitácora? Solo el dominio de la empresa. */
export function remitentePermitido(email: string, dominio: string): boolean {
  const p = partes(email);
  return !!p && p.dominio === dominio.trim().toLowerCase().replace(/^@/, "");
}

// Dónde empieza lo citado de una respuesta («El … escribió:» de Gmail, que puede partirse en dos líneas; «On … wrote:»;
// el bloque «De: / Enviado:» o «-----Mensaje original-----» de Outlook). Un correo REENVIADO no se corta: ahí lo de abajo
// es justamente lo que se quiere guardar.
const CITA_GMAIL = /(^|\n)[ \t]*(El|On)[ \t][^\n]*(\n[^\n]*)?\b(escribió|wrote)[ \t]*:[ \t]*(\n|$)/i;
const CITA_OUTLOOK = /(^|\n)[ \t]*(-{2,}[ \t]*(Mensaje original|Original Message)[ \t]*-{2,}|_{8,}[ \t]*\n[ \t]*(De|From)[ \t]*:)/i;
const REENVIO = /(^|\n)[ \t]*-{3,}[ \t]*(Forwarded message|Mensaje reenviado)[ \t]*-{3,}/i;

/** El texto nuevo de un correo: sin el historial citado de una respuesta ni las líneas «>» del final. */
export function cuerpoSinCitas(texto: string): string {
  let t = texto.replace(/\r\n?/g, "\n");
  const reenvio = t.search(REENVIO);
  const cortes = [t.search(CITA_GMAIL), t.search(CITA_OUTLOOK)].filter((i) => i >= 0 && (reenvio < 0 || i < reenvio));
  if (cortes.length) t = t.slice(0, Math.min(...cortes));
  // Líneas citadas con «>» que quedaron al final (algunos clientes no ponen la línea «escribió:»).
  t = t.replace(/(\n[ \t]*>[^\n]*)+[\s]*$/, "");
  return t.replace(/[ \t]+$/gm, "").replace(/\n{3,}/g, "\n\n").trim();
}

/** El texto de la entrada de la bitácora: asunto y cuerpo, recortado a `maximo`. */
export function textoDeCorreo(o: { asunto: string; cuerpo: string; maximo: number }): string {
  const asunto = o.asunto.replace(/\s+/g, " ").trim() || "(sin asunto)";
  const cabecera = `✉️ Por correo · ${asunto}`;
  const cuerpo = cuerpoSinCitas(o.cuerpo);
  const completo = cuerpo ? `${cabecera}\n\n${cuerpo}` : cabecera;
  if (completo.length <= o.maximo) return completo;
  const aviso = "\n\n… (recortado: el correo era más largo)";
  return completo.slice(0, o.maximo - aviso.length).trimEnd() + aviso;
}
