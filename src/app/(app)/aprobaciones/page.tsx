"use client";

// /aprobaciones — New Limit Date por aprobar (respaldo en la app de la tarjeta de Google Chat; pedido 2026-12-11). No está en el menú ni en
// /roles: la abre el enlace de la tarjeta de Chat o el que comparte el PM. Cualquier cuenta con rol entra, y cada quien ve solo lo que
// puede resolver (sus solicitudes como Sponsor; un Admin, todas). Reglas: features/tableros/dominio/nueva-fecha.ts.

import { ErrorBox, Loader } from "@/components/ui";
import { enviar, useCarga } from "@/features/tableros/ui/comun";
import { ResolverSolicitud } from "@/features/tableros/ui/tablero/NuevaFecha";
import { nombresDe, type SolicitudFecha } from "@/features/tableros/dominio/nueva-fecha";
import type { DatosTarjetaFecha } from "@/features/google-chat/flujos/nueva-fecha/tarjeta";

interface Datos {
  solicitudes: { solicitud: SolicitudFecha; vista: DatosTarjetaFecha }[];
  esAdmin: boolean;
}

function Fila({ etiqueta, children }: { etiqueta: string; children: string }) {
  return (
    <div className="grid grid-cols-[180px_1fr] gap-2 text-[0.82rem]">
      <span className="font-semibold text-[var(--text-muted)]">{etiqueta}</span>
      <span className="whitespace-pre-wrap text-[var(--text-primary)]">{children}</span>
    </div>
  );
}

export default function AprobacionesPage() {
  const { data, error, recargar } = useCarga<Datos>("/api/aprobaciones");

  return (
    <div className="mx-auto max-w-3xl">
      <div className="mb-4">
        <h1 className="text-lg font-bold text-[var(--text-primary)]">Aprobaciones</h1>
        <p className="text-[0.82rem] text-[var(--text-muted)]">
          Nuevas fechas límite que esperan tu aprobación. La fecha solo entra en vigor si la apruebas (puedes dejarle un comentario al PM); si la rechazas, el PM recibe tu motivo.
        </p>
      </div>
      {error ? <ErrorBox msg={error} /> : !data ? <Loader /> : !data.solicitudes.length ? (
        <div className="rounded-lg border px-5 py-6 text-center text-[0.85rem] text-[var(--text-muted)]" style={{ borderColor: "var(--border)" }}>
          No tienes nuevas fechas por aprobar.
        </div>
      ) : (
        <ul className="flex flex-col gap-3">
          {data.solicitudes.map(({ solicitud: s, vista: v }) => (
            <li key={s.id} className="flex flex-col gap-2 rounded-xl border px-5 py-4" style={{ borderColor: "var(--border)", background: "var(--bg-surface)" }}>
              <div>
                <div className="text-[0.92rem] font-semibold text-[var(--text-primary)]">{v.proyecto}</div>
                <div className="text-[0.8rem] text-[var(--text-muted)]">{v.elemento}</div>
              </div>
              <Fila etiqueta="Nueva fecha límite pedida">{v.fecha}</Fila>
              <Fila etiqueta="Fecha que cambia">{v.fechaAnterior ? `${v.fechaAnterior} (New Limit Date vigente)` : v.fechaLimite ? `${v.fechaLimite} (Limit Date)` : "Sin fecha límite"}</Fila>
              <Fila etiqueta="Razón">{v.razon}</Fila>
              <Fila etiqueta="Responsable del atraso">{v.responsable}</Fila>
              <Fila etiqueta="Pedida por">{v.solicitante}</Fila>
              {v.sinSponsor
                ? <p className="text-[0.76rem] text-[var(--text-muted)]">Este proyecto no tiene Sponsor: la resuelve un Admin.</p>
                : data.esAdmin && <p className="text-[0.76rem] text-[var(--text-muted)]">La aprueba {nombresDe(s.aprobadores)}; como Admin puedes resolverla en su lugar.</p>}
              <ResolverSolicitud onResolver={async (decision, motivo, comentario) => {
                await enviar("/api/aprobaciones", "POST", { solicitudId: s.id, decision, motivo, comentario });
                await recargar();
              }} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
