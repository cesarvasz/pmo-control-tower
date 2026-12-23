"use client";

// Lo que comparten los editores de celda: sus props y un popover simple.

import { useEffect, useRef, type MouseEvent, type ReactNode } from "react";
import type { Columna } from "../../dominio/tablero";
import type { Traslape } from "../../dominio/carga";

export interface PersonaCorta { id: string; nombre: string; activo: boolean; rol?: string | null }

export interface ArchivoCelda { id: string; elementoId: string; columnaId: string | null; nombre: string; tamano: number | null }

/** Lo que necesitan las celdas que miran fuera de su elemento (relaciones, archivos, errores). */
export interface EntornoCelda {
  ligados: Record<string, { nombre: string; elementos: { id: string; nombre: string }[] }>;
  archivos: ArchivoCelda[];
  /** columnaId → error de su fórmula */
  errores: Map<string, string>;
  /** `${elementoId}:${columnaId}` → cuánto pasó el Costo de lo planeado (se pinta en rojo). */
  sobrecostos?: Map<string, number>;
  /** Para la barra del CPM: la etiqueta del Status del elemento (su color y su categoría), o null si no tiene. */
  statusDe?(elementoId: string): { texto: string; color: string; categoria: string } | null;
  /** Carga de los Responsables (dominio/carga.ts): solo en los tableros de proyecto, cuando ya llegaron las tareas de todos. */
  carga?: {
    /** Sus Responsables con OTRAS tareas en su mismo periodo (vacío = sin riesgo). */
    traslapes(elementoId: string): Traslape[];
    /** Cuántas tareas tiene cada persona en el periodo del elemento, sin contarlo a él; null = el elemento no tiene CPM. */
    conteo(elementoId: string): Map<string, number> | null;
  };
  subir(elementoId: string, columnaId: string, archivo: File): Promise<void>;
  descargar(archivoId: string): Promise<void>;
  borrarArchivo(archivoId: string): Promise<void>;
}

export interface PropsCelda<V = unknown, C = unknown> {
  /** Elemento al que pertenece la celda. */
  elementoId?: string;
  entorno?: EntornoCelda;
  columna: Columna;
  /** Config ya validada por el tipo. */
  config: C;
  /** Valor ya validado (null = vacío). */
  valor: V | null;
  editable: boolean;
  personas: PersonaCorta[];
  /** null = vaciar la celda. */
  onCambiar(v: V | null): void;
}

export const claseCelda = "block min-h-[30px] w-full truncate px-2 py-1 text-left text-[0.82rem]";

/** Botón que ocupa toda la celda: muestra el valor y abre el editor (recibe el clic para anclar). */
export function BotonCelda({ editable, onClick, children, title, tono }: {
  editable: boolean; onClick?: (e: MouseEvent<HTMLElement>) => void; children: ReactNode; title?: string;
  /** Pinta la celda de azul (fin de semana) o de rojo (festivo); ver globals.css, `.cal-celda`. */
  tono?: "finde" | "festivo" | null;
}) {
  if (!editable) return <span className={`${claseCelda} cal-celda`} data-tono={tono ?? undefined} title={title}>{children}</span>;
  return (
    <button type="button" onClick={onClick} title={title} data-tono={tono ?? undefined} className={`${claseCelda} cal-celda rounded hover:bg-[var(--bg-hover)]`}>
      {children}
    </button>
  );
}

/** Rectángulo de la celda donde se hizo clic (para ubicar el popover). */
export const anclaDe = (e: MouseEvent<HTMLElement>) => e.currentTarget.getBoundingClientRect();

/**
 * Panel flotante junto a la celda. Va en posición fija (no lo recorta el scroll de la tabla);
 * se cierra con clic afuera, Escape o al desplazar la página.
 */
/** `alto`: lo que mide el contenido, para decidir si se abre hacia arriba cuando abajo no cabe. */
export function Popover({ ancla, onCerrar, children, ancho = 240, alto = 320 }: { ancla: DOMRect; onCerrar: () => void; children: ReactNode; ancho?: number; alto?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const fuera = (e: globalThis.MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) onCerrar(); };
    const tecla = (e: KeyboardEvent) => { if (e.key === "Escape") onCerrar(); };
    const scroll = (e: Event) => { if (ref.current && !ref.current.contains(e.target as Node)) onCerrar(); };
    document.addEventListener("mousedown", fuera);
    document.addEventListener("keydown", tecla);
    window.addEventListener("scroll", scroll, true);
    return () => {
      document.removeEventListener("mousedown", fuera);
      document.removeEventListener("keydown", tecla);
      window.removeEventListener("scroll", scroll, true);
    };
  }, [onCerrar]);
  const arriba = ancla.bottom + alto > window.innerHeight && ancla.top > alto;
  const left = Math.max(8, Math.min(ancla.left, window.innerWidth - ancho - 8));
  return (
    <div
      ref={ref}
      className="fixed z-[9500] rounded-lg border p-2 shadow-lg"
      style={{
        width: ancho, left, background: "var(--bg-surface)", borderColor: "var(--border)",
        ...(arriba ? { bottom: window.innerHeight - ancla.top + 4 } : { top: ancla.bottom + 4 }),
      }}
    >
      {children}
    </div>
  );
}

export const vacio = <span className="text-[var(--text-muted)] opacity-40">—</span>;
