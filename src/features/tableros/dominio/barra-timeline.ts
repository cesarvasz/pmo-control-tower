// Barra del CPM (y de cualquier columna Plan inicio–fin), como la de Monday (pedidos 2026-12-10). Lógica PURA.
//   · El COLOR es el de la etiqueta del Status del elemento (Done verde, Stuck rojo, Future Steps azul…).
//   · El PROGRESO solo se ve cuando el Status está «en curso» (Working On It): la parte pintada es el tiempo transcurrido del rango
//     (días corridos desde el inicio hasta hoy, hoy cuenta, ÷ días del rango); el resto queda del mismo color, más apagado.
//   · Con cualquier otro Status la píldora va llena con su color (Done además lleva ✓). Sin Status: gris, sin relleno.
//   · Texto corto como el de Monday: «dic 21 - 24», «dic 29 - ene 2»; si alguna fecha no es del año en curso lleva el año: «dic 29 '26 - ene 2 '27».

import type { Rango } from "./tipos-columna/timeline";
import { etiquetaStatus, type ConfigStatus, type EtiquetaStatus } from "./tipos-columna/status";
import { tipoColumna } from "./tipos-columna";
import type { Columna, Elemento } from "./tablero";

/** La etiqueta del Status del elemento (la columna con rol «status» de su nivel), o null si no tiene. */
export function statusDe(columnas: Columna[], e: Pick<Elemento, "parentId" | "valores">): EtiquetaStatus | null {
  const nivel = e.parentId ? "sub" : "item";
  const c = columnas.find((x) => x.nivel === nivel && x.rol === "status" && x.tipo === "status");
  const v = c ? e.valores[c.id] : null;
  if (!c || typeof v !== "string") return null;
  return etiquetaStatus(tipoColumna("status")!.config.validar(c.config) as ConfigStatus, v) ?? null;
}

/** «progreso»: Status en curso (se pinta lo transcurrido) · «lleno»: otro Status (toda la píldora con su color) · «sin_status»: gris. */
export type ModoBarra = "progreso" | "lleno" | "sin_status";

export interface BarraTimeline {
  /** 0 a 1: la parte pintada con el color del Status. */
  progreso: number;
  modo: ModoBarra;
  /** Status en una etiqueta de categoría «hecho» (Done): lleva ✓. */
  hecho: boolean;
  /** Color de la etiqueta del Status (null sin Status). */
  color: string | null;
  texto: string;
}

const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const DIA = 86_400_000;
const ms = (iso: string) => Date.parse(`${iso}T00:00:00Z`);

/** «dic 21 - 24» / «dic 29 - ene 2» / «ene 4 - 8 '27» / «dic 29 '26 - ene 2 '27» (con el año si alguna fecha no es del año de `hoy`). */
export function textoRangoCorto(r: Rango, hoy: string): string {
  const [ad, md, dd] = r.desde.split("-");
  const [ah, mh, dh] = r.hasta.split("-");
  const conAnio = ad !== hoy.slice(0, 4) || ah !== hoy.slice(0, 4);
  const anio = (a: string) => ` '${a.slice(2)}`;
  const dia = (m: string, d: string) => `${MESES[Number(m) - 1]} ${Number(d)}`;
  if (r.desde === r.hasta) return `${dia(md, dd)}${conAnio ? anio(ad) : ""}`;
  // Años distintos: cada fecha con el suyo. Mismo año: el año (si va) una sola vez, al final.
  if (ad !== ah) return `${dia(md, dd)}${anio(ad)} - ${dia(mh, dh)}${anio(ah)}`;
  const fin = md === mh ? `${Number(dh)}` : dia(mh, dh);
  return `${dia(md, dd)} - ${fin}${conAnio ? anio(ah) : ""}`;
}

/** Parte del rango que ya pasó (hoy cuenta), de 0 a 1. */
export function tiempoTranscurrido(r: Rango, hoy: string): number {
  if (hoy < r.desde) return 0;
  if (hoy > r.hasta) return 1;
  const total = Math.round((ms(r.hasta) - ms(r.desde)) / DIA) + 1;
  const pasados = Math.round((ms(hoy) - ms(r.desde)) / DIA) + 1;
  return Math.min(1, Math.max(0, pasados / total));
}

export function barraTimeline(r: Rango, hoy: string, status: Pick<EtiquetaStatus, "color" | "categoria"> | null): BarraTimeline {
  const texto = textoRangoCorto(r, hoy);
  if (!status) return { progreso: 0, modo: "sin_status", hecho: false, color: null, texto };
  if (status.categoria === "en_curso") return { progreso: tiempoTranscurrido(r, hoy), modo: "progreso", hecho: false, color: status.color, texto };
  return { progreso: 1, modo: "lleno", hecho: status.categoria === "hecho", color: status.color, texto };
}
