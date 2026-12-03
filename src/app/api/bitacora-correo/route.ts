// src/app/api/bitacora-correo/route.ts
// La llama el Apps Script de la cuenta del PMO (apps-script/bitacora-correo.gs) con Authorization: Bearer
// BITACORA_CORREO_SECRET. Reglas en features/tableros/{dominio,datos}/correo-bitacora.ts.
//   POST { op: "recibir", mensajeId, de, para, asunto, texto, adjuntos } → { resultados } (con URLs para subir adjuntos)
//   POST { op: "confirmar", archivoIds }                                → { confirmados, faltan }

import { NextResponse } from "next/server";
import { confirmarAdjuntos, esElScript, recibirCorreo, type CorreoEntrante } from "@/features/tableros/datos/correo-bitacora";
import { respuestaDeError } from "@/features/tableros/datos/errores";

export const dynamic = "force-dynamic";

const texto = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "");

/** El cuerpo del script → un correo (lo que no tiene la forma esperada se descarta o queda vacío). */
function correoDe(d: Record<string, unknown>): CorreoEntrante | null {
  const de = (d.de ?? {}) as Record<string, unknown>;
  const mensajeId = texto(d.mensajeId, 500).trim();
  const email = texto(de.email, 320).trim();
  if (!mensajeId || !email) return null;
  return {
    mensajeId,
    de: { email, nombre: texto(de.nombre, 200) },
    para: Array.isArray(d.para) ? d.para.filter((x): x is string => typeof x === "string").slice(0, 50) : [],
    asunto: texto(d.asunto, 500),
    texto: texto(d.texto, 50_000),
    adjuntos: (Array.isArray(d.adjuntos) ? d.adjuntos : []).slice(0, 30).flatMap((x, i) => {
      const a = (x ?? {}) as Record<string, unknown>;
      const nombre = texto(a.nombre, 255).trim();
      return nombre ? [{
        indice: typeof a.indice === "number" ? a.indice : i, nombre,
        tipoMime: texto(a.tipoMime, 120) || null, tamano: typeof a.tamano === "number" && a.tamano >= 0 ? a.tamano : 0,
      }] : [];
    }),
  };
}

export async function POST(request: Request) {
  try {
    if (!esElScript(request.headers.get("authorization"))) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
    const d = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    if (!d) return NextResponse.json({ error: "Falta el cuerpo de la petición" }, { status: 400 });
    if (d.op === "confirmar") return NextResponse.json(await confirmarAdjuntos(d.archivoIds));
    if (d.op !== "recibir") return NextResponse.json({ error: "Operación desconocida" }, { status: 400 });
    const correo = correoDe(d);
    if (!correo) return NextResponse.json({ error: "Faltan mensajeId o el remitente" }, { status: 400 });
    return NextResponse.json({ resultados: await recibirCorreo(correo) });
  } catch (err) {
    return respuestaDeError(err);
  }
}
