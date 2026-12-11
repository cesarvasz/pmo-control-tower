"use client";

// Avisos de actividad de toda la app (estado en lib/actividad.ts, que alimenta authedFetch):
// - BarraProgreso: la barrita de arriba mientras algo carga, se guarda o se abre otra página.
// - IndicadorActividad: «Guardando… → ✓ Guardado» (o «✕ No se guardó») y «Cargando…» si una carga tarda, en la barra superior.
// - AvisoAlSalir: si se cierra o recarga la pestaña con un guardado en curso, el navegador pregunta antes.
// - PendienteEnlace: dentro de un <Link>; marca la navegación en curso (y un puntito en el enlace) mientras abre la página.

import { useEffect, useSyncExternalStore } from "react";
import { useLinkStatus } from "next/link";
import {
  empezarActividad, ESTADO_INICIAL, hayActividad, leerActividad, leerAviso, suscribirActividad, type Aviso,
} from "@/lib/actividad";

export function useActividad() {
  return useSyncExternalStore(suscribirActividad, leerActividad, () => ESTADO_INICIAL);
}

/** El aviso que toca AHORA (el almacén lo recalcula solo cuando vence algo, p. ej. «Guardado» a los 2.5 s). */
function useAviso(): Aviso | null {
  return useSyncExternalStore(suscribirActividad, leerAviso, () => null);
}

export function BarraProgreso() {
  const estado = useActividad();
  if (!hayActividad(estado)) return null;
  return <div className="barra-actividad print:hidden" aria-hidden />;
}

const ESTILO_AVISO: Record<Aviso["tono"], { color: string; background: string; borderColor: string }> = {
  guardando: { color: "var(--text-secondary)", background: "var(--bg-hover)", borderColor: "var(--border)" },
  cargando: { color: "var(--text-muted)", background: "transparent", borderColor: "var(--border)" },
  guardado: { color: "var(--ok)", background: "var(--ok-bg)", borderColor: "var(--ok)" },
  error: { color: "var(--bad)", background: "var(--bad-bg)", borderColor: "var(--bad)" },
};

export function IndicadorActividad() {
  const aviso = useAviso();
  return (
    // role=status siempre presente: los lectores de pantalla anuncian cada cambio de texto.
    <span role="status" aria-live="polite" className="inline-flex min-w-0 items-center">
      {aviso && (
        <span
          title={aviso.detalle ? `${aviso.texto}: ${aviso.detalle}` : aviso.texto}
          className="aviso-actividad inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-1 text-[0.75rem] font-semibold"
          style={ESTILO_AVISO[aviso.tono]}
        >
          {aviso.tono === "guardando" || aviso.tono === "cargando"
            ? <span className="spinner-mini" aria-hidden />
            : <span aria-hidden>{aviso.tono === "guardado" ? "✓" : "✕"}</span>}
          <span className="hidden sm:inline">{aviso.texto}</span>
          <span className="sr-only sm:hidden">{aviso.texto}</span>
        </span>
      )}
    </span>
  );
}

export function AvisoAlSalir() {
  useEffect(() => {
    const alSalir = (ev: BeforeUnloadEvent) => {
      if (leerActividad().guardado === 0) return;
      ev.preventDefault();
      ev.returnValue = ""; // navegadores viejos: sin esto no preguntan
    };
    window.addEventListener("beforeunload", alSalir);
    return () => window.removeEventListener("beforeunload", alSalir);
  }, []);
  return null;
}

export function PendienteEnlace() {
  const { pending } = useLinkStatus();
  // Mientras se abre la página cuenta como actividad (barra de arriba); al terminar (o si el enlace desaparece) se descuenta.
  useEffect(() => (pending ? empezarActividad("navegacion") : undefined), [pending]);
  return <span aria-hidden className={`enlace-pendiente ${pending ? "is-pending" : ""}`} />;
}
