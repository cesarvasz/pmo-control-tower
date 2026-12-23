// src/app/api/mejorar-texto/route.ts
// «✨ Mejorar texto» (2026-12-23): pule con Gemini un texto de la Bitácora o de la Reunión Diaria (lib/mejorarTexto.ts).
//  POST { texto, tipo: "bitacora" | "plan_accion" | "buenas_noticias" } → { texto }   (no guarda nada: lo decide quien escribe)
// Cualquier usuario con cuenta aprobada. Límite por usuario (en memoria, por instancia) para cuidar la cuota de la llave.

import { NextResponse } from "next/server";
import { requireSession } from "@/lib/users";
import { apiError } from "@/lib/api-errors";
import { generarConGemini } from "@/lib/gemini";
import { esTipoTexto, instruccionesPara, limpiarRespuesta, MAX_TEXTO_MEJORAR, textoParaModelo } from "@/lib/mejorarTexto";

export const dynamic = "force-dynamic";

const VENTANA_MS = 60_000;
const MAX_POR_VENTANA = 10;
const usos = new Map<string, number[]>();

function contarUso(uid: string) {
  const ahora = Date.now();
  const recientes = (usos.get(uid) ?? []).filter((t) => ahora - t < VENTANA_MS);
  if (recientes.length >= MAX_POR_VENTANA) throw new Error("ia-saturado");
  recientes.push(ahora);
  usos.set(uid, recientes);
}

const malo = (error: string) => NextResponse.json({ error }, { status: 400 });

export async function POST(request: Request) {
  try {
    const me = await requireSession(request.headers.get("authorization"));
    const body = (await request.json().catch(() => null)) as { texto?: unknown; tipo?: unknown } | null;
    const texto = typeof body?.texto === "string" ? body.texto.trim() : "";
    if (!texto) return malo("Escribe algo antes de mejorarlo");
    if (texto.length > MAX_TEXTO_MEJORAR) return malo(`El texto pasa de ${MAX_TEXTO_MEJORAR.toLocaleString("es-GT")} caracteres`);
    if (!esTipoTexto(body?.tipo)) return malo("Tipo de texto no válido");

    contarUso(me.uid);
    const mejorado = limpiarRespuesta(await generarConGemini(instruccionesPara(body.tipo), textoParaModelo(texto)));
    if (!mejorado) throw new Error("ia-sin-respuesta");
    return NextResponse.json({ texto: mejorado });
  } catch (err) {
    return apiError(err);
  }
}
