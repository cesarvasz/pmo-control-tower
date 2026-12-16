// src/lib/roiConCache.ts
// SOLO SERVIDOR. Las hojas de ROI (Apps Script: 003, Clonación, Implementación y 008) con la caché del servidor (cacheServidor).
// Tardan de 2 a 25 s y las piden varias pantallas (ROI, Control Tower, Players, Portafolio, Reunión Diaria) cada vez que se abren.
// Cada Apps Script rehace su propia copia cada 30 min (REFRESCO_MIN en sus .gs). Aquí:
//  · Una copia de hasta 5 min se sirve tal cual.
//  · Más vieja (hasta 24 h) se sirve AL INSTANTE y se renueva en segundo plano; /roi, si la copia que recibió tiene más de
//    45 min, se actualiza sola unos segundos después (ver roi/page.tsx). Antes, pasados 30 min se esperaba a Google.
//  · La copia se guarda también comprimida en Supabase (cache_externo): en Vercel cada servidor arranca sin memoria y, sin ella,
//    la primera vez que alguien abría /roi tras un rato sin uso esperaba a las cuatro hojas (de 2 a 5 s cada una).
// De la 003 se guarda la hoja CODIFICADA (1.1 MB en gzip), no las filas (~26 MB): se decodifica una vez por copia.
// `fresco` = el botón «Actualizar» de /roi (va a la fuente). El cron del histórico semanal usa las funciones sin caché.

import { conCache, HORA, MINUTO } from "@/lib/cacheServidor";
import { fetchClonacionRows } from "@/lib/clonacion";
import { fetchImplementacionRows } from "@/lib/implementacion";
import { fetchRoi003Copia, filasDeCopia, type Roi003Copia, type RoiResultado } from "@/lib/roi";
import { fetchRoi008Rows } from "@/lib/roi008";
import type { RoiRow } from "@/types";

const OPCIONES = { frescoMs: 5 * MINUTO, vigenteMs: 24 * HORA, persistir: true, comprimir: true } as const;

/** La 003 tal como la manda el Apps Script (sin decodificar): lo que pide /api/roi. */
export const roi003CopiaConCache = (fresco = false) =>
  conCache({ clave: "roi-003-copia", ...OPCIONES, forzar: fresco, traer: fetchRoi003Copia });

const decodificadas = new WeakMap<Roi003Copia, RoiRow[]>();

/** La 003 en filas (Control Tower y Players): decodificar 44 mil filas cuesta, así que se hace una vez por copia. */
export async function roi003ConCache(fresco = false): Promise<RoiResultado> {
  const copia = await roi003CopiaConCache(fresco);
  let rows = decodificadas.get(copia);
  if (!rows) {
    rows = filasDeCopia(copia);
    decodificadas.set(copia, rows);
  }
  return { rows, generado: copia.generado };
}

export const clonacionConCache = (fresco = false) =>
  conCache({ clave: "roi-clonacion", ...OPCIONES, forzar: fresco, traer: fetchClonacionRows });

export const implementacionConCache = (fresco = false) =>
  conCache({ clave: "roi-implementacion", ...OPCIONES, forzar: fresco, traer: fetchImplementacionRows });

export const roi008ConCache = (fresco = false) =>
  conCache({ clave: "roi-008", ...OPCIONES, forzar: fresco, traer: fetchRoi008Rows });

/** `?fresco=1`: el usuario pidió «Actualizar» y espera lo último de la hoja, no la copia. */
export const pideFresco = (request: Request) => new URL(request.url).searchParams.get("fresco") === "1";
