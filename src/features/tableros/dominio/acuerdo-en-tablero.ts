// Acuerdos de Prioridades C807 como items del tablero del proyecto (2026-12-30, pedido del usuario). Lógica PURA; el servidor
// (datos/acuerdos-tablero.ts) la aplica con las operaciones de siempre del tablero.
//
//  · Cada acuerdo que se registra en Prioridades (o en su vista pública) se agrega como un item al FINAL de la Fase 3 (Lanzamiento) del
//    proyecto ligado a la prioridad que se eligió en el formulario, con el Type «Acuerdo» (opción nueva de la columna Type: se agrega sola
//    si el tablero no la tiene), el CPM del día en que se registra a la fecha del acuerdo y su responsable en Responsible (Gerencia General
//    no es una persona del directorio: queda vacío). Nace «Working On It» con su Start Date, y su PM y su responsable reciben un
//    mensaje del bot (Vali; al responsable, pedido del usuario 2026-12-30). Quien es las dos cosas recibe uno solo.
//  · Cuenta como un entregable más de la Fase 3 en todas las métricas y en el CPM (decisión del usuario).
//  · El cierre va en los dos sentidos (decisión del usuario): Cumplido en Prioridades → Done en el tablero (con su Done Date); Done en el
//    tablero → el acuerdo queda cumplido; Desestimado → el item se archiva.
//  · Sin proyecto elegido (la prioridad no tiene) o sin Lanzamiento en el tablero, el acuerdo queda solo en Prioridades.

import type { ConfigDropdown } from "./tipos-columna/dropdown";

export const TIPO_ACUERDO = "Acuerdo";

/** Id de la opción «Acuerdo» cuando hay que agregarla. No es un número a propósito: las plantillas usan 1, 2, 3… y al actualizar un
 *  tablero desde su plantilla las opciones se emparejan primero por id (un «4» nuevo en la plantilla renombraría a «Acuerdo»). */
export const ID_OPCION_ACUERDO = "acuerdo";

const clave = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase();

/** La columna Type con la opción «Acuerdo»: la que ya tiene (sin distinguir mayúsculas ni tildes) o una nueva al final. `agregada` = hay
 *  que guardar la config nueva. */
export function conOpcionAcuerdo(config: ConfigDropdown): { config: ConfigDropdown; opcionId: string; agregada: boolean } {
  const ya = config.opciones.find((o) => clave(o.texto) === clave(TIPO_ACUERDO));
  if (ya) return { config, opcionId: ya.id, agregada: false };
  let id = ID_OPCION_ACUERDO;
  for (let n = 2; config.opciones.some((o) => o.id === id); n++) id = `${ID_OPCION_ACUERDO}-${n}`;
  return { config: { ...config, opciones: [...config.opciones, { id, texto: TIPO_ACUERDO }] }, opcionId: id, agregada: true };
}

/** El CPM del item: del día en que se registra (`hoy`) a la fecha del acuerdo, AAAA-MM-DD. Si la fecha ya pasó, solo ese día: el
 *  acuerdo nace vencido, como en Prioridades (su Limit Date es la fecha del acuerdo, no hoy). */
export function cpmDelAcuerdo(fecha: string, hoy: string): { desde: string; hasta: string } {
  return { desde: fecha < hoy ? fecha : hoy, hasta: fecha };
}

/** El proyecto al que va el acuerdo: el que mandó el formulario, si es uno de los ligados a la prioridad (se devuelve como está en la
 *  lista). Sin proyecto, null: el acuerdo queda solo en Prioridades. */
export function proyectoDelAcuerdo(ligados: string[], elegido: unknown): { codigo: string | null } | { error: string } {
  const pedido = typeof elegido === "string" ? elegido.trim().toUpperCase() : "";
  if (!pedido) return { codigo: null };
  const codigo = ligados.find((c) => c.trim().toUpperCase() === pedido);
  return codigo ? { codigo } : { error: "Ese proyecto ya no está ligado a la prioridad: recarga la página y vuelve a intentarlo." };
}

/** dd/mm/aaaa de una fecha AAAA-MM-DD. */
const fechaCorta = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
/** Sin < ni >: en Google Chat arman enlaces (<url|texto>). */
const seguro = (t: string) => t.replace(/[<>]/g, "").replace(/\s+/g, " ").trim();

/** A quién le llega el aviso de un acuerdo nuevo: al PM del proyecto, a su responsable o a quien es las dos cosas. */
export type DestinoAviso = "pm" | "responsable" | "ambos";

/** Los correos que reciben el aviso, sin repetir (quien es PM y responsable, uno solo con «ambos») y sin quien lo registró (ya lo
 *  sabe). Correos vacíos fuera; se comparan sin mayúsculas. */
export function destinatariosDelAviso(
  pms: (string | null | undefined)[], responsable: string | null | undefined, autor: string | null | undefined,
): { email: string; para: DestinoAviso }[] {
  const limpio = (e: string | null | undefined) => (e ?? "").trim().toLowerCase();
  const quien = limpio(autor);
  const resp = limpio(responsable);
  const out = new Map<string, DestinoAviso>();
  for (const e of pms.map(limpio)) if (e) out.set(e, e === resp ? "ambos" : "pm");
  if (resp && !out.has(resp)) out.set(resp, "responsable");
  if (quien) out.delete(quien);
  return [...out].map(([email, para]) => ({ email, para }));
}

const ENCABEZADO: Record<DestinoAviso, (proyecto: string) => string> = {
  pm: (p) => `📌 Se agregó un nuevo acuerdo a tu tablero *${p}*:`,
  responsable: (p) => `📌 Quedaste de responsable de un nuevo acuerdo en *${p}*:`,
  ambos: (p) => `📌 Se agregó un nuevo acuerdo a tu tablero *${p}* y quedaste de responsable:`,
};

/** El mensaje del bot. `quien` = el nombre de quien lo registró (null = desde la vista pública, sin sesión). `enlace` = el que puede
 *  abrir quien lo recibe (null = ninguno: no lleva enlace). */
export function avisoNuevoAcuerdo(d: {
  para: DestinoAviso; proyecto: string; prioridad: string; acuerdo: string; responsable: string; fecha: string; quien: string | null;
  enlace: { url: string; texto: string } | null;
}): string {
  const quien = d.quien ? seguro(d.quien) : "";
  // Al responsable no se le repite quién es el responsable: es quien lo recibe.
  const detalle = d.para === "pm"
    ? `Prioridad: ${seguro(d.prioridad)} · Responsable: ${seguro(d.responsable)} · Fecha: ${fechaCorta(d.fecha)}`
    : `Prioridad: ${seguro(d.prioridad)} · Fecha: ${fechaCorta(d.fecha)}`;
  return [
    ENCABEZADO[d.para](seguro(d.proyecto)),
    `«${seguro(d.acuerdo)}»`,
    detalle,
    `Quedó como un item «${TIPO_ACUERDO}» al final de Lanzamiento. ${quien ? `Lo registró ${quien} en Prioridades C807.` : "Se registró en Prioridades C807."}`,
    ...(d.enlace ? [`<${d.enlace.url}|${seguro(d.enlace.texto)}>`] : []),
  ].join("\n");
}
