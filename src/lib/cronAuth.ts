// src/lib/cronAuth.ts
// Quién puede llamar a las rutas de /api/cron/* (histórico semanal, recordatorios de New Limit Date, aviso de la Reunión
// Diaria, copias de Monday y de tableros). Vercel Cron manda "Authorization: Bearer $CRON_SECRET" en cada disparo, pero solo
// si la variable existe en el proyecto. Por eso, EN PRODUCCIÓN, sin la variable no hay forma de distinguir al cron de cualquier
// otra llamada: se rechaza todo (estas rutas escriben en la base, mandan mensajes y avisos). Antes, sin la variable se dejaba
// pasar a cualquiera. En local (`next dev`) sí se deja pasar sin secretos, para poder probarlas.
//
// `autorizarCron` es la regla PURA (con pruebas); `rechazoDeCron` es lo que llama cada ruta al empezar.

import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";

export type CronAuth =
  /** Puede correr. */
  | "ok"
  /** Hay secreto y el header no coincide (o falta). */
  | "no-autorizado"
  /** Producción sin `CRON_SECRET`: mala configuración, se rechaza. */
  | "sin-configurar";

/** Compara en tiempo constante (no revela cuántos caracteres del secreto acertó una llamada). */
function iguales(a: string, b: string): boolean {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  return ba.length === bb.length && timingSafeEqual(ba, bb);
}

export function autorizarCron(o: {
  /** `process.env.CRON_SECRET`. */
  secreto: string | undefined;
  /** Header `Authorization` de la llamada. */
  authorization: string | null;
  /** `process.env.NODE_ENV === "production"` (también en Preview de Vercel y en `next start`). */
  produccion: boolean;
}): CronAuth {
  // Vacío o solo espacios = no configurado. OJO: la comparación usa el valor TAL CUAL, sin
  // recortar: Vercel arma el header con el valor exacto de la variable.
  if (!o.secreto || !o.secreto.trim()) return o.produccion ? "sin-configurar" : "ok";
  return iguales(o.authorization ?? "", `Bearer ${o.secreto}`) ? "ok" : "no-autorizado";
}

/** Al empezar cada ruta de cron: null = puede correr; si no, la respuesta 401 que hay que devolver (antes de consultar o
 *  escribir nada). Sin CRON_SECRET en producción responde lo mismo que a un header malo, para no delatar la mala
 *  configuración, y lo avisa en los logs del servidor. */
export function rechazoDeCron(request: Request, ruta: string): NextResponse | null {
  const acceso = autorizarCron({
    secreto: process.env.CRON_SECRET,
    authorization: request.headers.get("authorization"),
    produccion: process.env.NODE_ENV === "production",
  });
  if (acceso === "ok") return null;
  if (acceso === "sin-configurar") {
    console.error(`[cron ${ruta}] CRON_SECRET no está configurada en este entorno: se rechaza la llamada y la tarea NO corre. ` +
      "Configúrala en Vercel (Project Settings → Environment Variables → Production) y vuelve a desplegar.");
  }
  return NextResponse.json({ error: "No autenticado" }, { status: 401 });
}
