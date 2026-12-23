"use client";

// Pantallas en vivo: cuando otro usuario cambia algo, la base avisa (lib/enVivo.ts) y la pantalla que lo muestra vuelve a
// pedir sus datos en silencio. Aquí van la conexión (el layout la monta), el gancho que usa cada pantalla y el punto
// «En vivo» de la barra superior.

import { useCallback, useEffect, useMemo, useRef, useSyncExternalStore } from "react";
import { crearRecargador, type Recargador } from "@/lib/enVivoRecarga";
import { dependenciaDe, leToca } from "@/lib/enVivoTablas";
import {
  encenderEnVivo, entornoNavegador, escucharCambios, escucharReconexion, leerEstadoEnVivo, suscribirEstadoEnVivo,
  type EstadoEnVivo,
} from "@/lib/enVivo";

/** Abre la conexión de avisos en vivo de esta pestaña mientras está montado (en el layout, con una cuenta con rol). */
export function ConexionEnVivo() {
  useEffect(() => encenderEnVivo(), []);
  return null;
}

export interface OpcionesRecargaEnVivo<T> {
  /** La lectura de /api que muestra la pantalla: de ella sale de qué tablas depende (lib/enVivoTablas.ts). null = apagado. */
  url: string | null;
  /** Vuelve a pedir los datos SIN avisar de la carga (authedFetch con `actividad: "silenciosa"`). */
  cargar: () => Promise<T>;
  /** Pone lo leído en pantalla. `false` = ya no sirve (algo local cambió mientras se leía): se vuelve a pedir. */
  aplicar: (datos: T) => void | false;
  /** Otros tableros que también muestra (los ligados de sus fórmulas): sus cambios también le tocan. */
  relacionados?: () => Iterable<string>;
  /** Recargar también por los cambios de esta pestaña. Por omisión no: la pantalla que los hizo ya los muestra. */
  propios?: boolean;
  esperaMs?: number;
  esperaMaxMs?: number;
  maxPorMinuto?: number;
}

/**
 * Mantiene al día una pantalla: cuando llega un aviso que le toca (o la conexión vuelve tras caerse), vuelve a pedir sus
 * datos con `cargar` y los pone con `aplicar`. Nunca en medio de un guardado de esta pestaña, ni con la pestaña oculta
 * (al volver a verla), y juntando los avisos seguidos en una sola lectura (lib/enVivoRecarga.ts).
 * Devuelve `avisar`, para pedir una recarga como si hubiera llegado un aviso (no hace nada sin `url`).
 */
export function useRecargaEnVivo<T>(opciones: OpcionesRecargaEnVivo<T>): { avisar: () => void } {
  // Lo último que pidió la pantalla, para los avisos que lleguen después (se actualiza tras cada render).
  const ultimas = useRef(opciones);
  useEffect(() => { ultimas.current = opciones; });
  const actual = useRef<Recargador | null>(null);
  const avisar = useCallback(() => actual.current?.avisar(), []);
  const { url, esperaMs, esperaMaxMs, maxPorMinuto } = opciones;
  const dependencia = useMemo(() => (url ? dependenciaDe(url) : null), [url]);

  useEffect(() => {
    if (!dependencia) return;
    const recargador = crearRecargador<T>(
      {
        cargar: () => ultimas.current.cargar(),
        aplicar: (datos) => ultimas.current.aplicar(datos),
        esperaMs, esperaMaxMs, maxPorMinuto,
      },
      entornoNavegador,
    );
    const dejarCambios = escucharCambios((cambio) => {
      const o = ultimas.current;
      if (cambio.propio && !o.propios) return;
      if (leToca(dependencia, cambio, o.relacionados?.())) recargador.avisar();
    });
    const dejarReconexion = escucharReconexion(() => recargador.avisar());
    actual.current = recargador;
    return () => {
      dejarCambios();
      dejarReconexion();
      recargador.detener();
      if (actual.current === recargador) actual.current = null;
    };
  }, [dependencia, esperaMs, esperaMaxMs, maxPorMinuto]);

  return useMemo(() => ({ avisar }), [avisar]);
}

const ESTILO_ESTADO: Record<Exclude<EstadoEnVivo, "apagado">, { color: string; texto: string; detalle: string }> = {
  conectado: {
    color: "var(--ok)",
    texto: "En vivo",
    detalle: "En vivo: lo que otros cambien aparece solo en esta pantalla.",
  },
  conectando: {
    color: "var(--text-muted)",
    texto: "Conectando…",
    detalle: "Conectando los cambios en vivo…",
  },
  "sin-conexion": {
    color: "var(--warn)",
    texto: "Sin conexión en vivo",
    detalle: "Sin conexión en vivo: se reintenta sola. Mientras tanto, lo que otros cambien no aparece hasta que vuelva o actualices.",
  },
};

/** El punto «En vivo» de la barra superior: verde conectado, gris conectando, ámbar si se cayó (se reintenta sola). */
export function IndicadorEnVivo() {
  const estado = useSyncExternalStore(suscribirEstadoEnVivo, leerEstadoEnVivo, () => "apagado" as const);
  if (estado === "apagado") return null;
  const e = ESTILO_ESTADO[estado];
  return (
    <span className="inline-flex items-center gap-1.5" title={e.detalle} aria-label={e.detalle} role="status">
      <span aria-hidden className="inline-block h-2 w-2 rounded-full" style={{ background: e.color }} />
      <span className="hidden lg:inline">{e.texto}</span>
    </span>
  );
}
