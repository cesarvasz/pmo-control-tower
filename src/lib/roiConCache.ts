// src/lib/roiConCache.ts
// SOLO SERVIDOR. Las hojas de ROI (Apps Script: 003, Clonación, Implementación y 008) con la caché del servidor (cacheServidor).
// Tardan de 3 a 25 s y las piden varias pantallas (ROI, Control Tower, Players, Portafolio, Reunión Diaria) cada vez que se abren.
// Cada Apps Script rehace su propia copia cada 30 min (REFRESCO_MIN en sus .gs): una copia de hasta 5 min se sirve tal cual; de 5 a
// 30 min se sirve al instante y se renueva en segundo plano; más vieja, se espera a Google como antes. Solo en memoria (la de 003
// pesa ~5 MB). `fresco` = el botón «Actualizar» de /roi (va a la fuente). El cron del histórico semanal usa las funciones sin caché.

import { conCache, MINUTO } from "@/lib/cacheServidor";
import { fetchClonacionRows } from "@/lib/clonacion";
import { fetchImplementacionRows } from "@/lib/implementacion";
import { fetchRoiRows } from "@/lib/roi";
import { fetchRoi008Rows } from "@/lib/roi008";

const VENTANAS = { frescoMs: 5 * MINUTO, vigenteMs: 30 * MINUTO } as const;

export const roi003ConCache = (fresco = false) =>
  conCache({ clave: "roi-003", ...VENTANAS, forzar: fresco, traer: fetchRoiRows });

export const clonacionConCache = (fresco = false) =>
  conCache({ clave: "roi-clonacion", ...VENTANAS, forzar: fresco, traer: fetchClonacionRows });

export const implementacionConCache = (fresco = false) =>
  conCache({ clave: "roi-implementacion", ...VENTANAS, forzar: fresco, traer: fetchImplementacionRows });

export const roi008ConCache = (fresco = false) =>
  conCache({ clave: "roi-008", ...VENTANAS, forzar: fresco, traer: fetchRoi008Rows });

/** `?fresco=1`: el usuario pidió «Actualizar» y espera lo último de la hoja, no la copia. */
export const pideFresco = (request: Request) => new URL(request.url).searchParams.get("fresco") === "1";
