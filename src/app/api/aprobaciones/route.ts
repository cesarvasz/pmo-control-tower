// src/app/api/aprobaciones/route.ts
// Aprobaciones de New Limit Date (respaldo en la app de la tarjeta de Google Chat). Cualquier cuenta con rol entra; cada quien ve SOLO lo que
// puede resolver: las solicitudes donde es aprobador (Sponsor del proyecto); un Admin, todas las pendientes.
//  GET                                          → { solicitudes: [{ solicitud, vista }], esAdmin }
//  POST { solicitudId, decision, motivo? }      → { solicitud }   (decision: "aprobar" | "rechazar"; rechazar exige motivo)

import { NextResponse } from "next/server";
import { requireSession } from "@/lib/users";
import { BOOTSTRAP_ADMIN_ROLE_ID } from "@/lib/registry";
import { pendientesPara, resolverSolicitud } from "@/features/tableros/datos/nueva-fecha";
import { ErrorTablero, respuestaDeError } from "@/features/tableros/datos/errores";

export const dynamic = "force-dynamic";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(request: Request) {
  try {
    const me = await requireSession(request.headers.get("authorization"));
    const esAdmin = me.roleId === BOOTSTRAP_ADMIN_ROLE_ID;
    return NextResponse.json({ solicitudes: await pendientesPara(me.email, esAdmin), esAdmin });
  } catch (err) {
    return respuestaDeError(err);
  }
}

export async function POST(request: Request) {
  try {
    const me = await requireSession(request.headers.get("authorization"));
    const d = (await request.json().catch(() => null)) as { solicitudId?: unknown; decision?: unknown; motivo?: unknown; comentario?: unknown } | null;
    if (!d || typeof d.solicitudId !== "string" || !UUID_RE.test(d.solicitudId)) throw new ErrorTablero(400, "Falta la solicitud");
    if (d.decision !== "aprobar" && d.decision !== "rechazar") throw new ErrorTablero(400, "Decisión inválida");
    const solicitud = await resolverSolicitud({
      id: d.solicitudId, decision: d.decision, motivo: d.motivo, comentario: d.comentario, via: "app",
      quien: { email: me.email, nombre: me.displayName || me.email, uid: me.uid, esAdmin: me.roleId === BOOTSTRAP_ADMIN_ROLE_ID },
    });
    return NextResponse.json({ solicitud });
  } catch (err) {
    return respuestaDeError(err);
  }
}
